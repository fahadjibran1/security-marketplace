import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AuditLog } from '../../audit-log/entities/audit-log.entity';
import { Company } from '../entities/company.entity';
import { CompanyVerificationRecord, CompanyVerificationLicence } from '../entities/company-verification-record.entity';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { JwtPayload } from '../../auth/types/jwt-payload.type';
import {
  COMPANY_VERIFICATION_EVIDENCE_REQUIRED,
  COMPANY_VERIFICATION_REASON_REQUIRED,
  COMPANY_VERIFICATION_TRANSITIONS,
  CompanyVerificationStatus,
  isChecklistComplete,
  mandatoryEvidenceGaps,
} from '../company-verification';
import { SaveCompanyVerificationEvidenceDto } from '../dto/save-company-verification-evidence.dto';

export interface CompanyVerificationRecordView {
  id: number | null;
  companyId: number;
  companiesHouseStatus: string | null;
  companiesHouseNumberChecked: string | null;
  companiesHouseCheckedAt: Date | null;
  companiesHouseReference: string | null;
  representativeName: string | null;
  representativeRole: string | null;
  representativeVerificationStatus: string | null;
  licences: CompanyVerificationLicence[];
  supportingDocumentReferences: string | null;
  supportingNotes: string | null;
  reviewDueAt: Date | null;
  evidenceVerified: boolean;
  checklistComplete: boolean;
  reviewerUserId: number | null;
  reviewedAt: Date | null;
  reviewerDecisionNote: string | null;
  legacyEvidenceReviewRequired: boolean;
  evidenceGaps: string[];
}

/** What an S4 platform administrator sees to decide a company's verification. */
export interface CompanyVerificationAdminView {
  id: number;
  name: string;
  companyNumber: string;
  address: string;
  contactDetails: string;
  verificationStatus: CompanyVerificationStatus;
  verificationNote: string | null;
  verificationDecidedAt: Date | null;
  /** When the owner account was created: the company's self-registration date. */
  registeredAt: Date | null;
  owner: { id: number; email: string; phone: string | null } | null;
  evidenceVerified: boolean;
  checklistComplete: boolean;
  legacyEvidenceReviewRequired: boolean;
  reviewDueAt: Date | null;
  verificationRecord: CompanyVerificationRecordView;
}

/** The verification actions kept in the audit log; the history shows nothing else from it. */
export const COMPANY_VERIFICATION_AUDIT_ACTIONS = [
  'company.verification_changed',
  'company.verification_reconsideration_requested',
  'company.verification_re_review_required',
] as const;

/** One verification decision or request, as the administrator sees it in the company's history. */
export interface CompanyVerificationHistoryEntry {
  id: number;
  action: (typeof COMPANY_VERIFICATION_AUDIT_ACTIONS)[number];
  at: Date;
  actor: { id: number; email: string; role: string } | null;
  fromStatus: CompanyVerificationStatus | null;
  toStatus: CompanyVerificationStatus | null;
  /** The administrator's reason (decisions) or the company's message (reconsideration requests). */
  note: string | null;
}

const asStatus = (value: unknown): CompanyVerificationStatus | null =>
  typeof value === 'string' && (Object.values(CompanyVerificationStatus) as string[]).includes(value) ? (value as CompanyVerificationStatus) : null;
const asText = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);
const emptyToNull = (value: string | null | undefined): string | null => {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};
const asDate = (value: string | Date | null | undefined): Date | null => {
  if (value === undefined || value === null || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

function recordView(companyId: number, record: CompanyVerificationRecord | null, status: CompanyVerificationStatus): CompanyVerificationRecordView {
  const view: CompanyVerificationRecordView = {
    id: record?.id ?? null,
    companyId,
    companiesHouseStatus: record?.companiesHouseStatus ?? null,
    companiesHouseNumberChecked: record?.companiesHouseNumberChecked ?? null,
    companiesHouseCheckedAt: record?.companiesHouseCheckedAt ?? null,
    companiesHouseReference: record?.companiesHouseReference ?? null,
    representativeName: record?.representativeName ?? null,
    representativeRole: record?.representativeRole ?? null,
    representativeVerificationStatus: record?.representativeVerificationStatus ?? null,
    licences: Array.isArray(record?.licences) ? record!.licences : [],
    supportingDocumentReferences: record?.supportingDocumentReferences ?? null,
    supportingNotes: record?.supportingNotes ?? null,
    reviewDueAt: record?.reviewDueAt ?? null,
    evidenceVerified: record?.evidenceVerified === true,
    checklistComplete: record?.checklistComplete === true,
    reviewerUserId: record?.reviewerUserId ?? null,
    reviewedAt: record?.reviewedAt ?? null,
    reviewerDecisionNote: record?.reviewerDecisionNote ?? null,
    legacyEvidenceReviewRequired: record?.legacyEvidenceReviewRequired === true
      || (!record && (status === CompanyVerificationStatus.APPROVED || status === CompanyVerificationStatus.SUSPENDED)),
    evidenceGaps: mandatoryEvidenceGaps(record),
  };
  view.checklistComplete = isChecklistComplete(record);
  return view;
}

function adminView(company: Company, record: CompanyVerificationRecord | null): CompanyVerificationAdminView {
  const verificationRecord = recordView(company.id, record, company.verificationStatus);
  return {
    id: company.id,
    name: company.name,
    companyNumber: company.companyNumber,
    address: company.address,
    contactDetails: company.contactDetails,
    verificationStatus: company.verificationStatus,
    verificationNote: company.verificationNote ?? null,
    verificationDecidedAt: company.verificationDecidedAt ?? null,
    registeredAt: company.user?.createdAt ?? null,
    owner: company.user ? { id: company.user.id, email: company.user.email, phone: company.user.phone ?? null } : null,
    evidenceVerified: verificationRecord.evidenceVerified,
    checklistComplete: verificationRecord.checklistComplete,
    legacyEvidenceReviewRequired: verificationRecord.legacyEvidenceReviewRequired,
    reviewDueAt: verificationRecord.reviewDueAt,
    verificationRecord,
  };
}

/**
 * SEC-PUBLIC-03 / S4-003: S4 platform administrators decide company verification. Every decision is a permitted
 * transition (COMPANY_VERIFICATION_TRANSITIONS), applied only if the company is still in the state the administrator saw
 * (compare-and-set, so two administrators cannot silently overwrite each other), and audited as
 * company.verification_changed with the before and after state. Approval also requires a completed evidence checklist.
 */
@Injectable()
export class CompanyVerificationService {
  constructor(
    @InjectRepository(Company) private readonly companies: Repository<Company>,
    @InjectRepository(AuditLog) private readonly auditLogs: Repository<AuditLog>,
    @InjectRepository(CompanyVerificationRecord) private readonly records: Repository<CompanyVerificationRecord>,
    private readonly auditLogService: AuditLogService,
  ) {}

  private async recordFor(companyId: number): Promise<CompanyVerificationRecord | null> {
    return this.records.findOne({ where: { companyId } });
  }

  private async recordsByCompany(ids: number[]): Promise<Map<number, CompanyVerificationRecord>> {
    if (!ids.length) return new Map();
    const rows = await this.records.find({ where: { companyId: In(ids) } });
    return new Map(rows.map((row) => [row.companyId, row]));
  }

  async list(status?: CompanyVerificationStatus): Promise<CompanyVerificationAdminView[]> {
    const rows = await this.companies.find({
      where: status ? { verificationStatus: status } : {},
      order: { id: 'ASC' },
    });
    const records = await this.recordsByCompany(rows.map((row) => row.id));
    return rows.map((row) => adminView(row, records.get(row.id) ?? null));
  }

  async get(companyId: number): Promise<CompanyVerificationAdminView> {
    const company = await this.companies.findOne({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');
    return adminView(company, await this.recordFor(companyId));
  }

  /**
   * The company's verification history, newest first, read from the audit log (the record every decision and
   * reconsideration request already writes). Only the verification fields of each entry are returned.
   */
  async history(companyId: number): Promise<CompanyVerificationHistoryEntry[]> {
    const company = await this.companies.findOne({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');
    const rows = await this.auditLogs.find({
      where: { company: { id: companyId }, entityType: 'company', action: In([...COMPANY_VERIFICATION_AUDIT_ACTIONS]) },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: 100,
    });
    return rows.map((row) => {
      const before = (row.beforeData ?? {}) as Record<string, unknown>;
      const after = (row.afterData ?? {}) as Record<string, unknown>;
      const reconsideration = row.action === 'company.verification_reconsideration_requested';
      return {
        id: row.id,
        action: row.action as CompanyVerificationHistoryEntry['action'],
        at: row.createdAt,
        actor: row.user ? { id: row.user.id, email: row.user.email, role: String(row.user.role) } : null,
        fromStatus: asStatus(before.verificationStatus),
        toStatus: asStatus(after.verificationStatus),
        note: reconsideration
          ? asText(after.message)
          : asText(after.verificationNote) ?? asText(after.reviewerDecisionNote) ?? asText(after.reason),
      };
    });
  }

  async saveEvidence(
    admin: JwtPayload,
    companyId: number,
    dto: SaveCompanyVerificationEvidenceDto,
  ): Promise<CompanyVerificationAdminView> {
    const company = await this.companies.findOne({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');

    let record = await this.recordFor(companyId);
    if (!record) {
      record = this.records.create({
        companyId,
        licences: [],
        evidenceVerified: false,
        checklistComplete: false,
        legacyEvidenceReviewRequired: false,
      });
    }

    if (dto.companiesHouseStatus !== undefined) record.companiesHouseStatus = dto.companiesHouseStatus;
    if (dto.companiesHouseNumberChecked !== undefined) record.companiesHouseNumberChecked = emptyToNull(dto.companiesHouseNumberChecked);
    if (dto.companiesHouseCheckedAt !== undefined) record.companiesHouseCheckedAt = asDate(dto.companiesHouseCheckedAt);
    if (dto.companiesHouseReference !== undefined) record.companiesHouseReference = emptyToNull(dto.companiesHouseReference);
    if (dto.representativeName !== undefined) record.representativeName = emptyToNull(dto.representativeName);
    if (dto.representativeRole !== undefined) record.representativeRole = emptyToNull(dto.representativeRole);
    if (dto.representativeVerificationStatus !== undefined) record.representativeVerificationStatus = dto.representativeVerificationStatus;
    if (dto.licences !== undefined) {
      record.licences = dto.licences.map((item) => ({
        kind: item.kind.trim(),
        reference: item.reference.trim(),
        expiresAt: item.expiresAt ?? null,
        notes: emptyToNull(item.notes ?? null),
      }));
    }
    if (dto.supportingDocumentReferences !== undefined) record.supportingDocumentReferences = emptyToNull(dto.supportingDocumentReferences);
    if (dto.supportingNotes !== undefined) record.supportingNotes = emptyToNull(dto.supportingNotes);
    if (dto.reviewDueAt !== undefined) record.reviewDueAt = asDate(dto.reviewDueAt);
    if (dto.reviewerDecisionNote !== undefined) record.reviewerDecisionNote = emptyToNull(dto.reviewerDecisionNote);

    record.checklistComplete = isChecklistComplete(record);
    if (dto.evidenceVerified === true) {
      if (!record.checklistComplete) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: COMPANY_VERIFICATION_EVIDENCE_REQUIRED,
          message: 'Reviewer confirmation needs the Companies House check and the authorised representative check first.',
          gaps: mandatoryEvidenceGaps({ ...record, evidenceVerified: true }),
        });
      }
      record.evidenceVerified = true;
      record.reviewerUserId = admin.sub;
      record.reviewedAt = new Date();
      record.legacyEvidenceReviewRequired = false;
    } else if (dto.evidenceVerified === false) {
      record.evidenceVerified = false;
    }

    const saved = await this.records.save(record);
    await this.auditLogService.log({
      company: { id: company.id },
      user: { id: admin.sub },
      action: 'company.verification_evidence_updated',
      entityType: 'company',
      entityId: company.id,
      beforeData: { verificationStatus: company.verificationStatus },
      afterData: {
        verificationStatus: company.verificationStatus,
        evidenceVerified: saved.evidenceVerified,
        checklistComplete: saved.checklistComplete,
        reviewerDecisionNote: saved.reviewerDecisionNote ?? null,
      },
    });
    return this.get(companyId);
  }

  /** Complete checklist used by staging seeders and certification specs. Not an HTTP route. */
  completeEvidenceFixture(companyNumber: string): SaveCompanyVerificationEvidenceDto {
    return {
      companiesHouseStatus: 'verified',
      companiesHouseNumberChecked: companyNumber,
      companiesHouseCheckedAt: new Date().toISOString(),
      companiesHouseReference: 'Companies House register',
      representativeName: 'Authorised Representative',
      representativeRole: 'Director',
      representativeVerificationStatus: 'verified',
      licences: [],
      evidenceVerified: true,
      reviewerDecisionNote: 'Mandatory checks recorded.',
      reviewDueAt: new Date(Date.now() + 365 * 864e5).toISOString(),
    };
  }

  async decide(
    admin: JwtPayload,
    companyId: number,
    target: CompanyVerificationStatus,
    reason?: string | null,
  ): Promise<CompanyVerificationAdminView> {
    const company = await this.companies.findOne({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');

    const from = company.verificationStatus;
    if (!COMPANY_VERIFICATION_TRANSITIONS[from]?.includes(target)) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'COMPANY_VERIFICATION_TRANSITION_NOT_ALLOWED',
        message: `A company that is ${from} cannot be moved to ${target}.`,
      });
    }

    const note = typeof reason === 'string' && reason.trim() ? reason.trim() : null;
    if (COMPANY_VERIFICATION_REASON_REQUIRED.includes(target) && !note) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'COMPANY_VERIFICATION_REASON_REQUIRED',
        message: 'A reason is required to reject or suspend a company; the company is shown it.',
      });
    }

    if (target === CompanyVerificationStatus.APPROVED) {
      const record = await this.recordFor(companyId);
      const gaps = mandatoryEvidenceGaps(record);
      if (gaps.length) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: COMPANY_VERIFICATION_EVIDENCE_REQUIRED,
          message: 'A company cannot be approved until the mandatory verification checks are recorded.',
          gaps,
        });
      }
    }

    const decidedAt = new Date();
    const result = await this.companies
      .createQueryBuilder()
      .update(Company)
      .set({ verificationStatus: target, verificationNote: note, verificationDecidedAt: decidedAt })
      .where('id = :companyId AND "verificationStatus" = :from', { companyId, from })
      .execute();
    if (!result.affected) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'COMPANY_VERIFICATION_CHANGED',
        message: 'This company\'s verification changed while you were deciding. Reload it and decide again.',
      });
    }

    await this.auditLogService.log({
      company: { id: company.id },
      user: { id: admin.sub },
      action: 'company.verification_changed',
      entityType: 'company',
      entityId: company.id,
      beforeData: { verificationStatus: from, verificationNote: company.verificationNote ?? null },
      afterData: { verificationStatus: target, verificationNote: note },
    });

    return this.get(companyId);
  }

  /** What the company itself is shown about its verification (GET /companies/me/verification). */
  async ownStatus(companyId: number): Promise<{ verificationStatus: CompanyVerificationStatus; verificationNote: string | null; verificationDecidedAt: Date | null }> {
    const company = await this.companies.findOne({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');
    return {
      verificationStatus: company.verificationStatus,
      verificationNote: company.verificationNote ?? null,
      verificationDecidedAt: company.verificationDecidedAt ?? null,
    };
  }

  /**
   * A REJECTED company, having corrected its registration, asks S4 to look again: rejected → pending_verification. The
   * administrator's earlier reason is cleared from the company's record (the audit log keeps it, with the company's
   * message), and the company waits for a new decision. Only from rejected: a pending, approved or suspended company has
   * nothing to reconsider (suspension is lifted only by S4). Evidence confirmation is cleared so the checks are reviewed again.
   */
  async requestReconsideration(user: JwtPayload, companyId: number, message?: string | null) {
    const company = await this.companies.findOne({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');
    if (company.verificationStatus !== CompanyVerificationStatus.REJECTED) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'COMPANY_VERIFICATION_TRANSITION_NOT_ALLOWED',
        message: 'Only a company whose verification was rejected can ask for it to be reconsidered.',
      });
    }
    const note = typeof message === 'string' && message.trim() ? message.trim() : null;
    const result = await this.companies
      .createQueryBuilder()
      .update(Company)
      .set({ verificationStatus: CompanyVerificationStatus.PENDING_VERIFICATION, verificationNote: null, verificationDecidedAt: null })
      .where('id = :companyId AND "verificationStatus" = :from', { companyId, from: CompanyVerificationStatus.REJECTED })
      .execute();
    if (!result.affected) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: 'COMPANY_VERIFICATION_CHANGED',
        message: 'Your company\'s verification changed in the meantime. Reload it and try again.',
      });
    }
    await this.resetEvidenceConfirmation(companyId);
    await this.auditLogService.log({
      company: { id: company.id },
      user: { id: user.sub },
      action: 'company.verification_reconsideration_requested',
      entityType: 'company',
      entityId: company.id,
      beforeData: { verificationStatus: CompanyVerificationStatus.REJECTED, verificationNote: company.verificationNote ?? null },
      afterData: { verificationStatus: CompanyVerificationStatus.PENDING_VERIFICATION, message: note },
    });
    return this.ownStatus(companyId);
  }

  private async resetEvidenceConfirmation(companyId: number): Promise<void> {
    const record = await this.recordFor(companyId);
    if (!record) return;
    record.evidenceVerified = false;
    record.checklistComplete = isChecklistComplete({ ...record, evidenceVerified: false });
    record.legacyEvidenceReviewRequired = false;
    await this.records.save(record);
  }
}
