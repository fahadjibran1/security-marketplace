import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GUARD_PROFILE_COMPLETE_SQL } from '../guard-profile/guard-profile-completeness';
import {
  AdminOverviewBucket,
  AdminOverviewCompanyCounts,
  AdminOverviewGuardCounts,
  AdminOverviewQueueCounts,
  AdminOverviewResponse,
} from './admin-overview.types';

const n = (value: unknown) => Number(value ?? 0);

function emptyGuards(): AdminOverviewGuardCounts {
  return {
    total: 0, emailVerified: 0, emailUnverified: 0, active: 0, suspended: 0,
    rejected: 0, pendingApproval: 0, incompleteProfiles: 0,
  };
}

function emptyCompanies(): AdminOverviewCompanyCounts {
  return { total: 0, pendingVerification: 0, approved: 0, rejected: 0, suspended: 0, onboarding: 0 };
}

function emptyQueues(): AdminOverviewQueueCounts {
  return {
    companyVerificationOutstanding: 0, screeningNeedsReview: 0, screeningAwaitingReview: 0,
    screeningUnderReview: 0, screeningRequiresAttention: 0, siaExpiringWithin30Days: 0, siaExpired: 0,
    rtwExpiringWithin30Days: 0, rtwExpired: 0, accountDeletionRequests: 0, unverifiedAccountsOlderThan24h: 0,
  };
}

function emptyBucket(): AdminOverviewBucket {
  return { guards: emptyGuards(), companies: emptyCompanies(), queues: emptyQueues() };
}

/**
 * Privacy-safe Platform Admin operational counts. Every query returns aggregates only: no names,
 * emails, licence numbers or other personal data leave this service.
 */
@Injectable()
export class AdminOverviewService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(): Promise<AdminOverviewResponse> {
    const [guardRows, companyRows, screeningRows, deletionRows, unverifiedRows] = await Promise.all([
      this.dataSource.query(`
        SELECT
          (g."demoCompanyId" IS NOT NULL) AS demo,
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE u."isEmailVerified" = true)::int AS "emailVerified",
          COUNT(*) FILTER (WHERE u."isEmailVerified" = false)::int AS "emailUnverified",
          COUNT(*) FILTER (WHERE g."approvalStatus" = 'approved' AND u.status = 'active')::int AS active,
          COUNT(*) FILTER (WHERE g."approvalStatus" = 'suspended' OR u.status = 'suspended')::int AS suspended,
          COUNT(*) FILTER (WHERE g."approvalStatus" = 'rejected')::int AS rejected,
          COUNT(*) FILTER (WHERE g."approvalStatus" = 'pending')::int AS "pendingApproval",
          COUNT(*) FILTER (WHERE NOT ${GUARD_PROFILE_COMPLETE_SQL})::int AS "incompleteProfiles",
          COUNT(*) FILTER (
            WHERE g."siaExpiryDate" IS NOT NULL
              AND g."siaExpiryDate" >= CURRENT_DATE
              AND g."siaExpiryDate" <= (CURRENT_DATE + INTERVAL '30 days')
          )::int AS "siaExpiringWithin30Days",
          COUNT(*) FILTER (WHERE g."siaExpiryDate" IS NOT NULL AND g."siaExpiryDate" < CURRENT_DATE)::int AS "siaExpired",
          COUNT(*) FILTER (
            WHERE g."rightToWorkExpiryDate" IS NOT NULL
              AND g."rightToWorkExpiryDate" >= CURRENT_DATE
              AND g."rightToWorkExpiryDate" <= (CURRENT_DATE + INTERVAL '30 days')
          )::int AS "rtwExpiringWithin30Days",
          COUNT(*) FILTER (
            WHERE g."rightToWorkExpiryDate" IS NOT NULL AND g."rightToWorkExpiryDate" < CURRENT_DATE
          )::int AS "rtwExpired"
        FROM guard_profiles g
        INNER JOIN users u ON u.id = g."userId"
        WHERE u."deletionCompletedAt" IS NULL
        GROUP BY (g."demoCompanyId" IS NOT NULL)
      `),
      this.dataSource.query(`
        SELECT
          (c."isDemo" = true) AS demo,
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE c."verificationStatus" = 'pending_verification')::int AS "pendingVerification",
          COUNT(*) FILTER (WHERE c."verificationStatus" = 'approved')::int AS approved,
          COUNT(*) FILTER (WHERE c."verificationStatus" = 'rejected')::int AS rejected,
          COUNT(*) FILTER (WHERE c."verificationStatus" = 'suspended')::int AS suspended,
          COUNT(*) FILTER (WHERE c.status = 'onboarding')::int AS onboarding
        FROM companies c
        INNER JOIN users u ON u.id = c."userId"
        WHERE u."deletionCompletedAt" IS NULL
        GROUP BY (c."isDemo" = true)
      `),
      this.dataSource.query(`
        SELECT
          (g."demoCompanyId" IS NOT NULL) AS demo,
          COUNT(*) FILTER (WHERE s.status IN ('READY_FOR_REVIEW', 'UNDER_REVIEW'))::int AS "screeningNeedsReview",
          COUNT(*) FILTER (WHERE s.status = 'READY_FOR_REVIEW')::int AS "screeningAwaitingReview",
          COUNT(*) FILTER (WHERE s.status = 'UNDER_REVIEW')::int AS "screeningUnderReview",
          COUNT(*) FILTER (WHERE s.status = 'REQUIRES_ATTENTION')::int AS "screeningRequiresAttention"
        FROM guard_screenings s
        INNER JOIN guard_profiles g ON g.id = s."guardId"
        INNER JOIN users u ON u.id = g."userId"
        WHERE u."deletionCompletedAt" IS NULL
        GROUP BY (g."demoCompanyId" IS NOT NULL)
      `),
      this.dataSource.query(`
        SELECT
          (
            EXISTS (SELECT 1 FROM guard_profiles g WHERE g."userId" = u.id AND g."demoCompanyId" IS NOT NULL)
            OR EXISTS (SELECT 1 FROM companies c WHERE c."userId" = u.id AND c."isDemo" = true)
          ) AS demo,
          COUNT(*)::int AS "accountDeletionRequests"
        FROM users u
        WHERE u."deletionRequestedAt" IS NOT NULL
          AND u."deletionCompletedAt" IS NULL
        GROUP BY 1
      `),
      this.dataSource.query(`
        SELECT
          (
            EXISTS (SELECT 1 FROM guard_profiles g WHERE g."userId" = u.id AND g."demoCompanyId" IS NOT NULL)
            OR EXISTS (SELECT 1 FROM companies c WHERE c."userId" = u.id AND c."isDemo" = true)
          ) AS demo,
          COUNT(*)::int AS "unverifiedAccountsOlderThan24h"
        FROM users u
        WHERE u."isEmailVerified" = false
          AND u."emailVerificationRequired" = true
          AND u."createdAt" < (NOW() - INTERVAL '24 hours')
          AND u."deletionCompletedAt" IS NULL
          AND u.role IN ('guard', 'company', 'company_admin')
        GROUP BY 1
      `),
    ]);

    const operational = emptyBucket();
    const demonstration = emptyBucket();
    const bucket = (demo: unknown) => (demo === true || demo === 't' ? demonstration : operational);

    for (const row of guardRows) {
      const target = bucket(row.demo);
      target.guards = {
        total: n(row.total),
        emailVerified: n(row.emailVerified),
        emailUnverified: n(row.emailUnverified),
        active: n(row.active),
        suspended: n(row.suspended),
        rejected: n(row.rejected),
        pendingApproval: n(row.pendingApproval),
        incompleteProfiles: n(row.incompleteProfiles),
      };
      target.queues.siaExpiringWithin30Days = n(row.siaExpiringWithin30Days);
      target.queues.siaExpired = n(row.siaExpired);
      target.queues.rtwExpiringWithin30Days = n(row.rtwExpiringWithin30Days);
      target.queues.rtwExpired = n(row.rtwExpired);
    }

    for (const row of companyRows) {
      const target = bucket(row.demo);
      target.companies = {
        total: n(row.total),
        pendingVerification: n(row.pendingVerification),
        approved: n(row.approved),
        rejected: n(row.rejected),
        suspended: n(row.suspended),
        onboarding: n(row.onboarding),
      };
      target.queues.companyVerificationOutstanding = n(row.pendingVerification);
    }

    for (const row of screeningRows) {
      const target = bucket(row.demo);
      target.queues.screeningNeedsReview = n(row.screeningNeedsReview);
      target.queues.screeningAwaitingReview = n(row.screeningAwaitingReview);
      target.queues.screeningUnderReview = n(row.screeningUnderReview);
      target.queues.screeningRequiresAttention = n(row.screeningRequiresAttention);
    }

    for (const row of deletionRows) {
      bucket(row.demo).queues.accountDeletionRequests = n(row.accountDeletionRequests);
    }

    for (const row of unverifiedRows) {
      bucket(row.demo).queues.unverifiedAccountsOlderThan24h = n(row.unverifiedAccountsOlderThan24h);
    }

    return { generatedAt: new Date().toISOString(), operational, demonstration };
  }
}
