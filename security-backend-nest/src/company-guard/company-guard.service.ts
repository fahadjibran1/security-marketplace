import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  CompanyGuard,
  CompanyGuardRelationshipType,
  CompanyGuardStatus,
} from './entities/company-guard.entity';
import { CreateCompanyGuardDto } from './dto/create-company-guard.dto';
import { UpdateCompanyGuardDto } from './dto/update-company-guard.dto';
import { CompanyService } from '../company/company.service';
import { CompanyMembershipService } from '../company-membership/company-membership.service';
import { CompanyPermission } from '../company-membership/company-membership-types';
import { GuardProfileService } from '../guard-profile/guard-profile.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { JwtPayload } from '../auth/types/jwt-payload.type';
import { UserRole } from '../user/entities/user.entity';
import { CompanyWorkforceRelationDto, toCompanyWorkforceRelationDto } from './dto/company-workforce-response';
import { readDemonstrationPairing } from '../company/demonstration/demonstration';

export const LINK_REQUIRES_INVITATION_MESSAGE =
  'Guards join your workforce by accepting an invitation from your company.';
/** A relationship between a demonstration and a genuine account (or two different demonstration companies), Migration 78. */
export const DEMONSTRATION_MISMATCH_MESSAGE = 'This Guard cannot join this company.';
export const REACTIVATION_REQUIRES_INVITATION_MESSAGE =
  'A guard rejoins your workforce only by accepting a new invitation. To lift a block, set the guard to Inactive, then send an invitation.';

@Injectable()
export class CompanyGuardService {
  constructor(
    @InjectRepository(CompanyGuard) private readonly companyGuardRepo: Repository<CompanyGuard>,
    private readonly companyService: CompanyService,
    private readonly membershipService: CompanyMembershipService,
    private readonly guardService: GuardProfileService,
    private readonly auditLogService: AuditLogService,
  ) {}

  findAll(): Promise<CompanyGuard[]> {
    return this.companyGuardRepo.find();
  }

  /** Platform Admin: the full relationship records (unchanged). Company users: see findWorkforceForCompanyUser. */
  async findAllForUser(user: JwtPayload): Promise<CompanyGuard[] | CompanyWorkforceRelationDto[]> {
    if (user.role === UserRole.ADMIN) {
      return this.findAll();
    }
    return this.findWorkforceForCompanyUser(user);
  }

  /**
   * The company's workforce list, projected for the caller: the relationship itself, and the guard as the caller's
   * membership role and that relationship's status allow (toCompanyWorkforceGuardDto). Never the guard's account,
   * the company owner's account, notes or approval flags.
   */
  async findWorkforceForCompanyUser(user: JwtPayload): Promise<CompanyWorkforceRelationDto[]> {
    const { company, membershipRole } = await this.membershipService.resolveCompanyContext(
      user.sub, user.role, CompanyPermission.GUARDS_VIEW,
    );

    const relations = await this.companyGuardRepo.find({
      where: { company: { id: company.id } },
      order: { createdAt: 'DESC' },
    });
    return relations.map((relation) => toCompanyWorkforceRelationDto(relation, membershipRole));
  }

  /**
   * The signed-in Guard's own workforce memberships, for the "My Companies" view.
   *
   * Guard identity comes from the authenticated user and nothing else — no guardId is accepted, so
   * one Guard cannot read another's relationships. ACTIVE only: an INACTIVE or BLOCKED relationship
   * is the Company's internal state and is not something the Guard is shown.
   *
   * Projected deliberately narrowly. A Guard learns the Company's name, the terms they agreed to and
   * when they agreed — never the Company's own record, its other guards, or its internal status.
   */
  async listForGuardUser(user: JwtPayload) {
    const guard = await this.guardService.findByUserId(user.sub);
    if (!guard) throw new NotFoundException('Guard profile not found');

    const relations = await this.companyGuardRepo.find({
      where: { guard: { id: guard.id }, status: CompanyGuardStatus.ACTIVE },
      order: { createdAt: 'DESC' },
    });

    return relations
      .filter((relation) => relation.company)
      .map((relation) => ({
        companyId: relation.company.id,
        companyName: relation.company.name,
        relationshipType: relation.relationshipType,
        // Null for relationships established by hire or direct link rather than by invitation.
        acceptedAt: relation.acceptedAt ?? null,
        since: relation.acceptedAt ?? relation.createdAt,
      }));
  }

  async create(dto: CreateCompanyGuardDto): Promise<CompanyGuard> {
    const company = await this.companyService.findOne(dto.companyId);
    return this.createForCompany(company.id, dto);
  }

  /**
   * Platform ADMIN only: create a relationship directly (operator support path). Audited, because it
   * is the one way to put a guard into a workforce without that guard accepting an invitation.
   */
  async createForUser(user: JwtPayload, dto: CreateCompanyGuardDto): Promise<CompanyGuard> {
    if (user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Direct guard-pool membership requires platform administration or an accepted application');
    }
    const saved = await this.create(dto);
    await this.auditLogService.log({
      company: { id: saved.company.id },
      user: { id: user.sub },
      action: 'company_guard.admin_linked',
      entityType: 'company_guard',
      entityId: saved.id,
      beforeData: null,
      afterData: {
        status: saved.status,
        relationshipType: saved.relationshipType ?? null,
        guardId: saved.guard.id,
        companyId: saved.company.id,
      },
    });
    return saved;
  }

  /**
   * A company user asking to link a guard by id. A company cannot put a guard into its workforce by
   * naming one: a new relationship comes only from the guard accepting this company's invitation
   * (CompanyGuardInvitationService.accept) or from the company hiring the guard's own application
   * (ensureRelationship), and a relationship the company has set INACTIVE or BLOCKED is renewed only
   * by a fresh accepted invitation.
   *
   * The only thing still answered here is the idempotent no-op for a guard who is already ACTIVE in
   * this company, which tells the caller nothing it cannot already see. Every other case — no
   * relationship, INACTIVE, BLOCKED, or an id that matches no guard at all — takes the same single
   * query and gets the same 403, so the response never says whether a guard exists.
   */
  async linkForCompanyUser(user: JwtPayload, guardId: number): Promise<CompanyWorkforceRelationDto> {
    const { company, membershipRole } = await this.membershipService.resolveCompanyContext(
      user.sub, user.role, CompanyPermission.GUARDS_MANAGE,
    );

    const existing = await this.companyGuardRepo.findOne({
      where: { company: { id: company.id }, guard: { id: guardId } },
    });

    if (existing?.status === CompanyGuardStatus.ACTIVE) {
      return toCompanyWorkforceRelationDto(existing, membershipRole);
    }

    await this.auditLogService.log({
      company: { id: company.id },
      user: { id: user.sub },
      action: 'company_guard.link_refused',
      entityType: 'company_guard',
      entityId: existing?.id ?? null,
      beforeData: null,
      afterData: { requestedGuardId: guardId, companyId: company.id, existingStatus: existing?.status ?? null },
    });
    throw new ForbiddenException(LINK_REQUIRES_INVITATION_MESSAGE);
  }

  /**
   * Company-authorised status update: ACTIVE → INACTIVE / BLOCKED, and BLOCKED ↔ INACTIVE.
   * Never back to ACTIVE (see below). Tenant-scoped — company resolved from membership, never
   * trusted from client.
   */
  async updateStatusForCompanyUser(
    user: JwtPayload,
    companyGuardId: number,
    dto: UpdateCompanyGuardDto,
  ): Promise<CompanyWorkforceRelationDto> {
    const { company, membershipRole } = await this.membershipService.resolveCompanyContext(
      user.sub, user.role, CompanyPermission.GUARDS_MANAGE,
    );

    const relation = await this.companyGuardRepo.findOne({
      where: { id: companyGuardId, company: { id: company.id } },
    });

    if (!relation) {
      throw new NotFoundException('Company guard relationship not found.');
    }

    // A company may end or block a relationship, and may lift a block to INACTIVE, but it cannot
    // make a relationship ACTIVE again on its own: the guard rejoins only by accepting a new
    // invitation. Setting an ACTIVE relationship to ACTIVE remains a harmless no-op.
    if (dto.status === CompanyGuardStatus.ACTIVE && relation.status !== CompanyGuardStatus.ACTIVE) {
      throw new ForbiddenException(REACTIVATION_REQUIRES_INVITATION_MESSAGE);
    }

    const before = { status: relation.status };
    relation.status = dto.status;
    const saved = await this.companyGuardRepo.save(relation);
    await this.auditLogService.log({
      company: { id: company.id },
      user: { id: user.sub },
      action: 'company_guard.status_changed',
      entityType: 'company_guard',
      entityId: saved.id,
      beforeData: before,
      afterData: { status: dto.status, guardId: relation.guard.id, companyId: company.id },
    });
    return toCompanyWorkforceRelationDto(saved, membershipRole);
  }

  // Linking is a workforce-membership decision, not a deployment. It runs no deployment gate, so the
  // admin path and linkForCompanyUser now behave alike; ComplianceService.assertGuardAssignable is
  // applied when the Guard is attached to a shift.
  private async createForCompany(companyId: number, dto: CreateCompanyGuardDto): Promise<CompanyGuard> {
    const company = await this.companyService.findOne(companyId);
    const guard = await this.guardService.findOne(dto.guardId);
    // Not even a Platform Admin can link across the demonstration boundary (Migration 78).
    if (await readDemonstrationPairing(this.companyGuardRepo.manager, company.id, guard.id) === 'mismatched') {
      throw new ForbiddenException(DEMONSTRATION_MISMATCH_MESSAGE);
    }

    const exists = await this.companyGuardRepo.findOne({
      where: { company: { id: company.id }, guard: { id: guard.id } },
    });
    if (exists) throw new ConflictException('Company-guard relationship already exists');

    const row = this.companyGuardRepo.create({
      company,
      guard,
      status: dto.status ?? CompanyGuardStatus.ACTIVE,
      relationshipType: dto.relationshipType,
    });

    return this.companyGuardRepo.save(row);
  }

  /**
   * The tenancy gate for deployment: this Guard is in THIS Company's workforce. Since neither
   * platform approval nor S4 screening gates assignment any more, this assertion is what stops a
   * Company rostering an arbitrary Guard, so every path that attaches a Guard to a shift must call it.
   *
   * Accepts an EntityManager so it can see a relationship created earlier in the same transaction —
   * a hire that also creates a shift establishes the link and deploys in one unit of work.
   */
  async ensureActiveRelationship(companyId: number, guardId: number, manager?: EntityManager): Promise<CompanyGuard> {
    const relationRepo = manager?.getRepository(CompanyGuard) ?? this.companyGuardRepo;
    const relation = await relationRepo.findOne({
      where: { company: { id: companyId }, guard: { id: guardId }, status: CompanyGuardStatus.ACTIVE },
    });

    if (!relation) {
      throw new ForbiddenException('Guard is not active/approved for this company');
    }

    return relation;
  }

  async ensureRelationship(params: {
    companyId: number;
    guardId: number;
    relationshipType?: CompanyGuard['relationshipType'];
  }, manager?: EntityManager): Promise<CompanyGuard> {
    const relationRepo = manager?.getRepository(CompanyGuard) ?? this.companyGuardRepo;
    const company = await this.companyService.findOne(params.companyId);
    const guard = await this.guardService.findOne(params.guardId);
    // Hiring never creates a relationship across the demonstration boundary (Migration 78). Locked FOR SHARE so a
    // concurrent designation (FOR UPDATE on the same rows) cannot interleave with this hire.
    if (await readDemonstrationPairing(manager ?? this.companyGuardRepo.manager, company.id, guard.id, { lock: Boolean(manager) }) === 'mismatched') {
      throw new ForbiddenException(DEMONSTRATION_MISMATCH_MESSAGE);
    }

    const existing = await relationRepo.findOne({
      where: { company: { id: company.id }, guard: { id: guard.id } },
    });

    const relation =
      existing ??
      relationRepo.create({
        company,
        guard,
        relationshipType:
          params.relationshipType ?? CompanyGuardRelationshipType.APPROVED_CONTRACTOR,
      });

    relation.status = CompanyGuardStatus.ACTIVE;
    relation.relationshipType =
      params.relationshipType ??
      relation.relationshipType ??
      CompanyGuardRelationshipType.APPROVED_CONTRACTOR;
    return relationRepo.save(relation);
  }
}
