import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { JwtPayload } from '../../auth/types/jwt-payload.type';
import { UserRole } from '../../user/entities/user.entity';
import { CompanyVerificationStatus } from '../company-verification';

export const DEMONSTRATION_MFA_REQUIRED =
  'Designating a demonstration company needs a Platform Admin session signed in with two-step verification.';

export type DemonstrationDesignation = { companyId: number; isDemo: boolean; guardIds: number[] };

const ids = (rows: Array<Record<string, unknown>>, key: string) => [...new Set(rows.map((row) => Number(row[key])))].sort((a, b) => a - b);

/**
 * The demonstration designation (Migration 78). Only an S4 Platform Admin with a two-step verified session sets it; it
 * is atomic (one transaction, rows locked), audited (company.demonstration_designated) and one-way: there is no route
 * that clears companies."isDemo" or guard_profiles."demoCompanyId", so a demonstration account can never be converted
 * into a genuine one. A demonstration account is retired by suspending the company or deleting the Guard account.
 *
 * Every precondition is checked under the locks before anything is written; any failure is a 409 and changes nothing.
 */
@Injectable()
export class DemonstrationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly auditLogService: AuditLogService,
  ) {}

  async get(user: JwtPayload, companyId: number): Promise<DemonstrationDesignation> {
    this.assertPlatformAdmin(user);
    const [company] = await this.dataSource.query(`SELECT "id", "isDemo" FROM "companies" WHERE "id" = $1`, [companyId]);
    if (!company) throw new NotFoundException('Company not found.');
    const guards = await this.dataSource.query(`SELECT "id" FROM "guard_profiles" WHERE "demoCompanyId" = $1`, [companyId]);
    return { companyId, isDemo: company.isDemo === true, guardIds: ids(guards, 'id') };
  }

  async designate(user: JwtPayload, companyId: number, requestedGuardIds: number[]): Promise<DemonstrationDesignation & { changed: boolean }> {
    this.assertPlatformAdmin(user);
    if (user.mfa !== true) throw new ForbiddenException(DEMONSTRATION_MFA_REQUIRED);
    const guardIds = [...new Set(requestedGuardIds.map(Number))].sort((a, b) => a - b);

    return this.dataSource.transaction(async (manager) => {
      const [company] = await manager.query(
        `SELECT "id", "name", "isDemo", "verificationStatus" FROM "companies" WHERE "id" = $1 FOR UPDATE`, [companyId],
      );
      if (!company) throw new NotFoundException('Company not found.');
      if (company.verificationStatus !== CompanyVerificationStatus.APPROVED) {
        throw new ConflictException('Only an approved company can be designated a demonstration company.');
      }

      const guards = await manager.query(
        `SELECT "id", "demoCompanyId" FROM "guard_profiles" WHERE "id" = ANY($1::int[]) ORDER BY "id" FOR UPDATE`, [guardIds],
      );
      if (guards.length !== guardIds.length) throw new NotFoundException('Guard not found.');
      const boundElsewhere = guards.filter((g: any) => g.demoCompanyId !== null && Number(g.demoCompanyId) !== companyId);
      if (boundElsewhere.length) throw new ConflictException('A listed Guard already belongs to another demonstration company.');

      await this.assertPreconditions(manager, companyId, guardIds);

      const alreadyBound = guards.filter((g: any) => Number(g.demoCompanyId) === companyId).map((g: any) => Number(g.id));
      const changed = company.isDemo !== true || alreadyBound.length !== guardIds.length;
      if (changed) {
        await manager.query(`UPDATE "companies" SET "isDemo" = true WHERE "id" = $1`, [companyId]);
        await manager.query(`UPDATE "guard_profiles" SET "demoCompanyId" = $1 WHERE "id" = ANY($2::int[])`, [companyId, guardIds]);
      }
      const bound = await manager.query(`SELECT "id" FROM "guard_profiles" WHERE "demoCompanyId" = $1`, [companyId]);
      const result = { companyId, isDemo: true, guardIds: ids(bound, 'id') };
      if (changed) {
        await this.auditLogService.logInTransaction(manager, {
          company: { id: companyId },
          user: { id: user.sub },
          action: 'company.demonstration_designated',
          entityType: 'company',
          entityId: companyId,
          beforeData: { isDemo: company.isDemo === true, guardIds: alreadyBound },
          afterData: { isDemo: true, guardIds: result.guardIds, requestedGuardIds: guardIds },
        });
      }
      return { ...result, changed };
    });
  }

  /**
   * The company and the listed Guards must already be separate from every other tenant, so designation can never cut a
   * genuine relationship, obligation or application in half:
   *   1. every Guard with ANY relationship (any status) to this company is in the list (no genuine Guard is left inside);
   *   2. no listed Guard has a relationship (any status), job application or shift with any other company;
   *   3. no Guard outside the list has applied to this company's jobs or holds a shift of this company.
   */
  private async assertPreconditions(manager: EntityManager, companyId: number, guardIds: number[]) {
    const companyGuards = await manager.query(`SELECT "guardId" FROM "company_guards" WHERE "companyId" = $1`, [companyId]);
    const outsideList = ids(companyGuards, 'guardId').filter((id) => !guardIds.includes(id));
    if (outsideList.length) {
      throw new ConflictException('Every Guard linked to this company must be listed. The company has Guards who are not in the list.');
    }

    const [other] = await manager.query(
      `SELECT
         (SELECT count(*)::int FROM "company_guards" cg WHERE cg."guardId" = ANY($2::int[]) AND cg."companyId" <> $1) AS "relationships",
         (SELECT count(*)::int FROM "job_applications" a JOIN "jobs" j ON j."id" = a."jobId"
           WHERE a."guardId" = ANY($2::int[]) AND j."companyId" <> $1) AS "applications",
         (SELECT count(*)::int FROM "shifts" s LEFT JOIN "assignments" asg ON asg."id" = s."assignmentId"
           WHERE COALESCE(s."guardId", asg."guardId") = ANY($2::int[]) AND s."companyId" <> $1) AS "shifts"`,
      [companyId, guardIds],
    );
    if (other.relationships || other.applications || other.shifts) {
      throw new ConflictException('A listed Guard has a relationship, application or shift with another company.');
    }

    const [inside] = await manager.query(
      `SELECT
         (SELECT count(*)::int FROM "job_applications" a JOIN "jobs" j ON j."id" = a."jobId"
           WHERE j."companyId" = $1 AND NOT (a."guardId" = ANY($2::int[]))) AS "applications",
         (SELECT count(*)::int FROM "shifts" s LEFT JOIN "assignments" asg ON asg."id" = s."assignmentId"
           WHERE s."companyId" = $1 AND COALESCE(s."guardId", asg."guardId") IS NOT NULL
             AND NOT (COALESCE(s."guardId", asg."guardId") = ANY($2::int[]))) AS "shifts"`,
      [companyId, guardIds],
    );
    if (inside.applications || inside.shifts) {
      throw new ConflictException('Guards outside the list have applications or shifts with this company.');
    }
  }

  private assertPlatformAdmin(user: JwtPayload) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException('Only an S4 platform administrator can do this.');
  }
}
