import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Company } from '../company/entities/company.entity';
import { GuardProfileService } from '../guard-profile/guard-profile.service';
import { CompanyMembershipService } from '../company-membership/company-membership.service';
import { CompanyPermission } from '../company-membership/company-membership-types';
import { NotificationService } from '../notification/notification.service';
import { UpsertComplianceRecordDto } from './dto/upsert-compliance-record.dto';
import { GuardComplianceService } from './guard-compliance.service';
import {
  ComplianceRecord,
  ComplianceRecordStatus,
} from './entities/compliance-record.entity';
import { UserRole, UserStatus } from '../user/entities/user.entity';
import { readDemonstrationPairing } from '../company/demonstration/demonstration';

/** The same answer ensureActiveRelationship gives, so a mismatched demonstration pair reveals nothing. */
const NOT_IN_WORKFORCE = 'Guard is not active/approved for this company';

@Injectable()
export class ComplianceService {
  constructor(
    @InjectRepository(ComplianceRecord) private readonly complianceRepo: Repository<ComplianceRecord>,
    private readonly membershipService: CompanyMembershipService,
    private readonly guardProfileService: GuardProfileService,
    private readonly notificationService: NotificationService,
    private readonly guardComplianceService: GuardComplianceService,
  ) {}

  async listForCompanyUser(userId: number, userRole: UserRole) {
    const company = await this.getCompanyForUser(userId, userRole);
    return this.listForCompany(company.id);
  }

  async listForCompany(companyId: number) {
    const records = await this.complianceRepo.find({
      where: { company: { id: companyId } },
      order: { expiryDate: 'ASC', id: 'DESC' },
    });
    const updated = await this.refreshStatuses(records);
    return updated;
  }

  async listForGuardUser(userId: number) {
    const guard = await this.guardProfileService.findByUserId(userId);
    if (!guard) throw new NotFoundException('Guard profile not found');
    const records = await this.complianceRepo.find({
      where: { guard: { id: guard.id } },
      order: { expiryDate: 'ASC', id: 'DESC' },
    });
    return this.refreshStatuses(records);
  }

  async upsertForCompanyUser(userId: number, userRole: UserRole, dto: UpsertComplianceRecordDto) {
    const company = await this.getCompanyForUser(userId, userRole, CompanyPermission.COMPLIANCE_MANAGE);
    // Ownership first: the Guard must be related to the authenticated Company (CompanyGuard link or an
    // eligible pre-hire application). Authorising before the lookup keeps unrelated and non-existent
    // Guards indistinguishable (403 either way).
    const authorizedGuardId = await this.guardComplianceService.authorizeGuardForCompanyMutation(company.id, dto.guardId);
    const guard = await this.guardProfileService.findOne(authorizedGuardId);
    const existing = await this.complianceRepo.findOne({
      where: { company: { id: company.id }, guard: { id: guard.id }, type: dto.type },
    });
    const status = this.deriveStatus(dto.expiryDate);
    const normalized = {
      documentName: dto.documentName.trim(),
      documentNumber: dto.documentNumber?.trim() || null,
      issueDate: dto.issueDate || null,
      expiryDate: dto.expiryDate,
      status,
      reminderSentAt: status === ComplianceRecordStatus.VALID ? null : existing?.reminderSentAt ?? null,
    };
    if (!normalized.documentName) {
      throw new BadRequestException('Document name is required.');
    }
    const record = existing
      ? Object.assign(existing, normalized)
      : this.complianceRepo.create({ ...normalized, company, guard, type: dto.type });
    return this.complianceRepo.save(record);
  }

  /**
   * Deployment gate. A Guard may be attached to a Company's shift only when their account is usable
   * and that Company's own compliance file for them is clean.
   *
   * S4 screening is deliberately NOT consulted here. A security company that recruited, vetted and
   * employs its own Guards may deploy them on S4 without buying the S4 screening service; screening
   * is an optional trust layer surfaced through ScreeningService.companyOutcome(s), never a condition
   * of deployment. Do not reintroduce isGuardVetted into this method.
   *
   * The legacy guard_profiles.approvalStatus / .isApproved / .status columns are likewise NOT
   * consulted. They are written by a platform-admin action but stored per-Guard rather than per
   * relationship, so reading them here let one Company's decision unlock a Guard for every other
   * Company. They are retained only as history (see GuardProfile) and MUST NOT be used for
   * authorisation or for any company-scoped deployment decision.
   *
   * Callers are responsible for asserting the ACTIVE CompanyGuard relationship before calling this —
   * see CompanyGuardService.ensureActiveRelationship. That assertion is what scopes a Guard to one
   * Company, and it is load-bearing now that no platform-wide flag is consulted.
   *
   * Demonstration designation (Migration 78, see company/demonstration/demonstration.ts):
   *   - a mismatched pair (demo with genuine either way, or another demonstration company's Guard) is refused here, on
   *     every assignment path, whatever compliance records exist;
   *   - ONLY the authorised pair (a demonstration company and a Guard designated to that same company) with an ACTIVE
   *     relationship skips the compliance blockers, because no genuine check exists or may be recorded for it. Nothing
   *     else is skipped: leave, availability, overlap, fatigue and every other rule are enforced by the callers as usual;
   *   - a genuine pair takes exactly the path below, unchanged.
   */
  async assertGuardAssignable(companyId: number, guardId: number) {
    const guard = await this.guardProfileService.findOne(guardId);
    if (guard.user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Guard account is not active.');
    }
    const db = this.complianceRepo.manager;
    const pairing = await readDemonstrationPairing(db, companyId, guardId);
    if (pairing === 'mismatched') throw new ForbiddenException(NOT_IN_WORKFORCE);
    if (pairing === 'demonstration') {
      const [relationship] = await db.query(
        `SELECT 1 FROM "company_guards" WHERE "companyId" = $1 AND "guardId" = $2 AND "status" = 'ACTIVE'`,
        [companyId, guardId],
      );
      if (!relationship) throw new ForbiddenException(NOT_IN_WORKFORCE);
      return;
    }
    const blockers = await this.guardComplianceService.getBlockingReasons(companyId, guardId);
    if (blockers.length) {
      throw new ForbiddenException(`Guard compliance invalid: ${blockers[0]}`);
    }
  }

  async getBlockingRecords(companyId: number, guardId: number) {
    return this.guardComplianceService.getBlockingReasons(companyId, guardId);
  }

  async runDailyComplianceReminders() {
    return this.guardComplianceService.runDailyComplianceReminders();
  }

  deriveStatus(expiryDate: string | Date) {
    const expiry = this.toDateOnly(expiryDate);
    if (!expiry) return ComplianceRecordStatus.EXPIRED;
    const today = this.toDateOnly(new Date())!;
    const days = Math.floor((expiry.getTime() - today.getTime()) / 86400000);
    if (days < 0) return ComplianceRecordStatus.EXPIRED;
    if (days <= 30) return ComplianceRecordStatus.EXPIRING;
    return ComplianceRecordStatus.VALID;
  }

  private async refreshStatuses(records: ComplianceRecord[]) {
    const changed: ComplianceRecord[] = [];
    records.forEach((record) => {
      const nextStatus = this.deriveStatus(record.expiryDate);
      if (record.status !== nextStatus) {
        record.status = nextStatus;
        if (nextStatus === ComplianceRecordStatus.VALID) {
          record.reminderSentAt = null;
        }
        changed.push(record);
      }
    });
    if (changed.length) {
      await this.complianceRepo.save(changed);
    }
    return records;
  }

  private async getCompanyForUser(userId: number, userRole: UserRole, permission: CompanyPermission = CompanyPermission.COMPLIANCE_VIEW): Promise<Company> {
    const { company } = await this.membershipService.resolveCompanyContext(userId, userRole, permission);
    return company;
  }

  private toDateOnly(value: string | Date) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    date.setHours(0, 0, 0, 0);
    return date;
  }
}
