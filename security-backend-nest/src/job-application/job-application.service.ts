import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { JobApplication } from './entities/job-application.entity';
import { CreateJobApplicationDto } from './dto/create-job-application.dto';
import { JobService } from '../job/job.service';
import { GuardProfileService } from '../guard-profile/guard-profile.service';
import { AssignmentService } from '../assignment/assignment.service';
import { HireApplicationDto } from './dto/hire-application.dto';
import { ShiftService } from '../shift/shift.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { NotificationService } from '../notification/notification.service';
import { NotificationType } from '../notification/entities/notification.entity';
import { JwtPayload } from '../auth/types/jwt-payload.type';
import { isCompanyRole, UserRole } from '../user/entities/user.entity';
import { CompanyMembershipService } from '../company-membership/company-membership.service';
import { CompanyPermission } from '../company-membership/company-membership-types';
import { SiteService } from '../site/site.service';
import { CompanyGuardService } from '../company-guard/company-guard.service';
import { CompanyGuardRelationshipType } from '../company-guard/entities/company-guard.entity';
import { ReviewJobApplicationDto } from './dto/review-job-application.dto';
import { AvailabilityService } from '../availability/availability.service';
import { Job } from '../job/entities/job.entity';
import { GuardJobApplicationView, toGuardJobApplicationView } from '../job/dto/guard-job.view';
import { isCompanyApproved } from '../company/company-verification';
import { readDemonstrationPairing } from '../company/demonstration/demonstration';

@Injectable()
export class JobApplicationService {
  constructor(
    @InjectRepository(JobApplication)
    private readonly appRepo: Repository<JobApplication>,
    private readonly jobsService: JobService,
    private readonly guardService: GuardProfileService,
    private readonly assignmentService: AssignmentService,
    private readonly shiftService: ShiftService,
    private readonly auditLogService: AuditLogService,
    private readonly notificationService: NotificationService,
    private readonly siteService: SiteService,
    private readonly companyGuardService: CompanyGuardService,
    private readonly availabilityService: AvailabilityService,
    private readonly dataSource: DataSource,
    private readonly membershipService: CompanyMembershipService,
  ) {}

  /**
   * Company context for recruitment actions. Resolved from membership so a permitted staff member
   * can act and an unpermitted one cannot — the previous companyService.findByUserId lookup answered
   * only for the account that owns the Company record, which bypassed the permission matrix entirely.
   * Hiring adds the Guard to the workforce, so it carries GUARDS_MANAGE; creating the shift that may
   * accompany a hire additionally carries SHIFTS_MANAGE, which is checked separately rather than
   * folded in, so neither permission is broadened by the other.
   */
  private async recruitmentCompany(user: JwtPayload, alsoCreatingShift = false) {
    const { company } = await this.membershipService.resolveCompanyContext(
      user.sub, user.role, CompanyPermission.GUARDS_MANAGE,
    );
    if (alsoCreatingShift) {
      await this.membershipService.resolveCompanyContext(
        user.sub, user.role, CompanyPermission.SHIFTS_MANAGE,
      );
    }
    return company;
  }

  findAll(): Promise<JobApplication[]> {
    return this.appRepo.find();
  }

  private normalizeApplicationStatus(status?: string | null) {
    if (!status) return 'applied';
    if (status === 'submitted') return 'applied';
    if (status === 'hired') return 'accepted';
    return status;
  }

  private normalizeApplication(application: JobApplication): JobApplication {
    application.status = this.normalizeApplicationStatus(application.status);
    return application;
  }

  private async resolveGuardForUser(user: JwtPayload) {
    const guard = await this.guardService.findByUserId(user.sub);
    if (!guard) throw new NotFoundException('Guard profile not found');
    return guard;
  }

  private async createForGuard(jobId: number, guardId: number): Promise<JobApplication> {
    const job = await this.jobsService.findOne(jobId);
    // SEC-PUBLIC-03: a job of a company that is not APPROVED does not exist for a Guard (the same 404 as an unknown id).
    if (!isCompanyApproved(job.company)) throw new NotFoundException('Job not found');
    const guard = await this.guardService.findOne(guardId);
    // Demonstration designation (Migration 78): a job of the other kind does not exist for this Guard either.
    if (await readDemonstrationPairing(this.appRepo.manager, job.company.id, guard.id) === 'mismatched') {
      throw new NotFoundException('Job not found');
    }

    if (job.status !== 'open') {
      throw new ConflictException('Job is not open for applications');
    }

    const existing = await this.appRepo.findOne({
      where: { job: { id: job.id }, guard: { id: guard.id } },
    });
    if (existing) throw new ConflictException('Application already exists for this guard/job');

    const application = this.appRepo.create({ job, guard, status: 'applied' });
    return this.appRepo.save(application);
  }

  /**
   * The recruitment pipeline for the caller's own company, or a Guard's own applications.
   *
   * Company context comes from the membership matrix, for the same reason review and hire do: the
   * previous lookup resolved the company from the account that owns the Company row, so a permitted
   * staff member was refused outright while no permission was checked for anyone.
   *
   * The permission is guards.manage, not guards.view, and deliberately so. Every membership role
   * holds guards.view, so it could never refuse anyone; and FINANCE's guards.view is documented as a
   * no-personal-data projection, which these rows are not — they carry candidate names and their
   * assignment and shift history. Recruitment is the population that acts on this pipeline, so it is
   * the population that may read it, and read and write stay on one permission.
   */
  async findAllForUser(user: JwtPayload): Promise<JobApplication[]> {
    if (user.role === UserRole.ADMIN) return this.findAll();

    if (isCompanyRole(user.role)) {
      const { company } = await this.membershipService.resolveCompanyContext(
        user.sub, user.role, CompanyPermission.GUARDS_MANAGE,
      );
      const applications = await this.appRepo.find({
        where: { job: { company: { id: company.id } } },
        relations: { assignments: { shifts: true } },
        order: { appliedAt: 'DESC' },
      });
      return applications.map((application) => this.normalizeApplication(application));
    }

    // Guards read their own applications through findOwnForGuard (the Guard view); nobody else reaches this point.
    throw new ForbiddenException('Insufficient permissions');
  }

  async findOwnForGuard(user: JwtPayload): Promise<GuardJobApplicationView[]> {
    // SEC-PUBLIC-01: a Guard's own applications, with each job reduced to its Guard view. The raw rows carried the job's
    // company owner account, site client contacts and billing rate, and the assignments' shifts; applying to every open
    // job would otherwise hand a Guard back everything GET /jobs no longer shows. The Guard app reads only the fields kept.
    const guard = await this.guardService.findByUserId(user.sub);
    if (!guard) throw new NotFoundException('Guard profile not found');
    const applications = await this.appRepo.find({
      where: { guard: { id: guard.id } },
      order: { appliedAt: 'DESC' },
    });
    return applications.map((application) => toGuardJobApplicationView(this.normalizeApplication(application)));
  }

  async findOne(id: number): Promise<JobApplication> {
    const app = await this.appRepo.findOne({
      where: { id },
      relations: { assignments: { shifts: true } },
    });
    if (!app) throw new NotFoundException('Job application not found');
    return this.normalizeApplication(app);
  }

  async create(dto: CreateJobApplicationDto, guardId: number): Promise<JobApplication> {
    return this.createForGuard(dto.jobId, guardId);
  }

  async createForUser(user: JwtPayload, dto: CreateJobApplicationDto): Promise<GuardJobApplicationView> {
    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException('Admin job application creation requires an explicit guard selection flow');
    }
    const guard = await this.resolveGuardForUser(user);
    const application = await this.createForGuard(dto.jobId, guard.id);
    return toGuardJobApplicationView(this.normalizeApplication(application));
  }

  /**
   * Hiring is an engagement decision, not a deployment. It deliberately does not run
   * assertGuardAssignable: a Company may accept a Guard before its compliance file for them is
   * complete, and S4 screening is never required to hire. The deployment gate applies when a shift
   * is actually created — including the shift this hire may create below, via ShiftService.create.
   */
  private async preflightHire(application: JobApplication, dto: HireApplicationDto) {
    if (!dto.createShift) return;
    if (!dto.siteId || !dto.start || !dto.end) {
      throw new BadRequestException('siteId, start and end are required when createShift=true');
    }

    const start = new Date(dto.start);
    const end = new Date(dto.end);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestException('A valid shift start and end are required');
    }

    const site = await this.siteService.findOne(dto.siteId);
    if (site.company.id !== application.job.company.id) {
      throw new ForbiddenException('Site does not belong to the job company');
    }

    await this.availabilityService.assertGuardCanTakeShift(
      application.job.company.id,
      application.guard.id,
      start,
      end,
    );
  }

  async hire(applicationId: number, dto: HireApplicationDto) {
    const candidate = await this.findOne(applicationId);
    if (candidate.status === 'accepted') throw new ConflictException('Application already accepted');
    if (candidate.status === 'rejected') throw new ConflictException('Rejected applications cannot be accepted');
    await this.preflightHire(candidate, dto);

    const { application, assignment, shiftResult } = await this.dataSource.transaction(async (manager) => {
      const jobRepo = manager.getRepository(Job);
      const lockedJob = await jobRepo
        .createQueryBuilder('job')
        .select('job.id')
        .where('job.id = :jobId', { jobId: candidate.job.id })
        .setLock('pessimistic_write')
        .getOne();
      if (!lockedJob) throw new NotFoundException('Job not found');

      const job = await jobRepo.findOne({ where: { id: lockedJob.id } });
      if (!job) throw new NotFoundException('Job not found');

      const application = await manager.getRepository(JobApplication).findOne({
        where: { id: applicationId },
        relations: { assignments: { shifts: true } },
      });
      if (!application) throw new NotFoundException('Job application not found');
      application.job = job;
      this.normalizeApplication(application);
      if (application.status === 'accepted') throw new ConflictException('Application already accepted');
      if (application.status === 'rejected') throw new ConflictException('Rejected applications cannot be accepted');

      const activeCount = await this.assignmentService.countActiveByJob(job.id, manager);
      if (activeCount >= job.guardsRequired) {
        throw new ConflictException('Job guard capacity reached');
      }

      application.status = 'accepted';
      application.hiredAt = new Date();
      await manager.getRepository(JobApplication).save(application);

      await this.companyGuardService.ensureRelationship({
        companyId: job.company.id,
        guardId: application.guard.id,
        relationshipType: CompanyGuardRelationshipType.APPROVED_CONTRACTOR,
      }, manager);

      const assignment =
        application.assignments?.[0] ??
        (await this.assignmentService.createFromHire(application, manager));
      const updatedActiveCount = await this.assignmentService.countActiveByJob(job.id, manager);
      job.status = updatedActiveCount >= job.guardsRequired ? 'filled' : 'open';
      await this.jobsService.save(job, manager);

      const shiftResult = dto.createShift
        ? await this.shiftService.create({
            assignmentId: assignment.id,
            siteId: dto.siteId,
            start: dto.start!,
            end: dto.end!,
          }, manager)
        : null;

      return { application, assignment, shiftResult };
    });

    await this.auditLogService.log({
      company: application.job.company,
      user: application.job.company?.user ? { id: application.job.company.user.id } : null,
      action: 'job_application.accepted',
      entityType: 'job_application',
      entityId: application.id,
      afterData: { applicationStatus: application.status, assignmentId: assignment.id },
    });

    if (application.guard?.user?.id) {
      await this.notificationService.createForUser({
        userId: application.guard.user.id,
        company: application.job.company,
        type: NotificationType.JOB_ASSIGNED,
        title: 'Application accepted',
        message: `Your application for ${application.job.title} has been accepted. Shift offers can now be assigned to you.`,
      });
    }

    return {
      application: this.normalizeApplication(application),
      assignment,
      shiftBundle: shiftResult,
    };
  }

  async reviewForUser(user: JwtPayload, applicationId: number, dto: ReviewJobApplicationDto) {
    const application = await this.findOne(applicationId);

    if (user.role !== UserRole.ADMIN) {
      const company = await this.recruitmentCompany(user);
      if (application.job.company.id !== company.id) {
        throw new ForbiddenException('Job application does not belong to the current company');
      }
    }

    if (dto.status === 'accepted') return this.hire(applicationId, {});
    if (application.status === 'accepted') {
      throw new ConflictException('Accepted applications cannot be moved back to review or rejected');
    }

    application.status = dto.status;
    await this.appRepo.save(application);

    await this.auditLogService.log({
      company: application.job.company,
      user: application.job.company?.user ? { id: application.job.company.user.id } : null,
      action: `job_application.${dto.status}`,
      entityType: 'job_application',
      entityId: application.id,
      afterData: { applicationStatus: application.status },
    });

    if (application.guard?.user?.id) {
      await this.notificationService.createForUser({
        userId: application.guard.user.id,
        company: application.job.company,
        type: NotificationType.SHIFT_REMINDER,
        title: dto.status === 'rejected' ? 'Application rejected' : 'Application under review',
        message:
          dto.status === 'rejected'
            ? `Your application for ${application.job.title} was rejected.`
            : `Your application for ${application.job.title} is under review.`,
      });
    }

    return this.normalizeApplication(application);
  }

  async hireForUser(user: JwtPayload, applicationId: number, dto: HireApplicationDto) {
    const application = await this.findOne(applicationId);

    if (user.role !== UserRole.ADMIN) {
      const company = await this.recruitmentCompany(user, Boolean(dto.createShift));
      if (application.job.company.id !== company.id) {
        throw new ForbiddenException('Job application does not belong to the current company');
      }
      if (dto.siteId) {
        const site = await this.siteService.findOne(dto.siteId);
        if (site.company.id !== company.id) {
          throw new ForbiddenException('Site does not belong to the current company');
        }
      }
    }

    return this.hire(applicationId, dto);
  }
}
