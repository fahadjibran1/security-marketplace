import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GUARD_PROFILE_COMPLETE_SQL } from '../guard-profile/guard-profile-completeness';
import { CASE_LIMIT } from './s4-cases-policy';

// This projection deliberately reads neither contacts nor evidence into the application.
// Profile completeness reuses the existing portal rule; only the boolean result leaves SQL.
export const CASE_QUERY = `
  WITH candidates AS (
    SELECT 'guard'::text AS kind, g.id::text AS "internalId", u."createdAt" AS created,
      (u."isEmailVerified" IS FALSE AND u."emailVerificationRequired" IS TRUE) AS "emailPending",
      (u."isEmailVerified" IS FALSE AND u."emailVerificationRequired" IS TRUE AND u."createdAt" < NOW() - INTERVAL '24 hours') AS "emailAged",
      NOT COALESCE(${GUARD_PROFILE_COMPLETE_SQL}, false) AS "profileIncomplete",
      (g."approvalStatus" = 'pending') AS "humanReviewPending"
    FROM public.guard_profiles g JOIN public.users u ON u.id = g."userId"
    WHERE g."demoCompanyId" IS NULL AND u."deletionRequestedAt" IS NULL AND u."deletionCompletedAt" IS NULL
      AND u.role = 'guard' AND u.status IN ('active', 'pending') AND g."approvalStatus" IN ('pending', 'approved')
    UNION ALL
    SELECT 'company'::text, c.id::text, u."createdAt",
      (u."isEmailVerified" IS FALSE AND u."emailVerificationRequired" IS TRUE),
      (u."isEmailVerified" IS FALSE AND u."emailVerificationRequired" IS TRUE AND u."createdAt" < NOW() - INTERVAL '24 hours'),
      false, (c."verificationStatus" = 'pending_verification')
    FROM public.companies c JOIN public.users u ON u.id = c."userId"
    WHERE c."isDemo" IS FALSE AND u."deletionRequestedAt" IS NULL AND u."deletionCompletedAt" IS NULL
      AND u.role IN ('company', 'company_admin') AND u.status IN ('active', 'pending') AND c.status IN ('onboarding', 'active') AND c."verificationStatus" IN ('pending_verification', 'approved')
  )
  SELECT kind, "internalId", "emailPending", "emailAged", "profileIncomplete", "humanReviewPending"
  FROM candidates
  WHERE "emailPending" OR "profileIncomplete" OR "humanReviewPending"
  ORDER BY "emailAged" DESC NULLS LAST, created ASC NULLS LAST, kind, "internalId"
  LIMIT $1
`;

@Injectable()
export class S4CasesService {
  constructor(private readonly db: DataSource) {}
  getCurrent() {
    return this.db.transaction(async manager => {
      await manager.query('SET TRANSACTION READ ONLY');
      await manager.query("SET LOCAL statement_timeout = '1500ms'");
      await manager.query("SET LOCAL lock_timeout = '250ms'");
      return manager.query(CASE_QUERY, [CASE_LIMIT + 1]);
    });
  }
}
