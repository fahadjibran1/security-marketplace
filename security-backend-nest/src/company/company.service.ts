import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Company } from './entities/company.entity';
import { CompanyVerificationRecord } from './entities/company-verification-record.entity';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { UserService } from '../user/user.service';
import { User } from '../user/entities/user.entity';
import { AuditLog } from '../audit-log/entities/audit-log.entity';
import { CompanyVerificationStatus, identityFieldsChanged, isChecklistComplete } from './company-verification';

@Injectable()
export class CompanyService {
  constructor(
    @InjectRepository(Company) private readonly companyRepo: Repository<Company>,
    private readonly userService: UserService,
    @InjectRepository(CompanyVerificationRecord) private readonly records: Repository<CompanyVerificationRecord>,
    @InjectRepository(AuditLog) private readonly auditLogs: Repository<AuditLog>,
  ) {}

  async create(dto: CreateCompanyDto, manager?: EntityManager): Promise<Company> {
    const repo = manager?.getRepository(Company) ?? this.companyRepo;
    const user = manager
      ? await manager.getRepository(User).findOne({ where: { id: dto.userId } })
      : await this.userService.findById(dto.userId);
    if (!user) throw new NotFoundException('User not found');
    const company = repo.create({ ...dto, user });
    return repo.save(company);
  }

  findAll(): Promise<Company[]> {
    return this.companyRepo.find();
  }

  async findOne(id: number): Promise<Company> {
    const company = await this.companyRepo.findOne({ where: { id } });
    if (!company) throw new NotFoundException('Company not found');
    return company;
  }

  async findByUserId(userId: number): Promise<Company | null> {
    return this.companyRepo.findOne({ where: { user: { id: userId } } });
  }

  async updateByUserId(userId: number, dto: UpdateCompanyDto): Promise<Company> {
    const company = await this.findByUserId(userId);
    if (!company) throw new NotFoundException('Company not found');
    return this.updateById(company.id, dto, userId);
  }

  async updateById(id: number, dto: UpdateCompanyDto, actorUserId?: number): Promise<Company> {
    const company = await this.findOne(id);
    const before = { name: company.name, companyNumber: company.companyNumber, address: company.address };
    const identityChanged = identityFieldsChanged(before, dto);
    Object.assign(company, dto);
    const saved = await this.companyRepo.save(company);

    if (identityChanged && saved.verificationStatus === CompanyVerificationStatus.APPROVED) {
      const decidedAt = new Date();
      const result = await this.companyRepo
        .createQueryBuilder()
        .update(Company)
        .set({
          verificationStatus: CompanyVerificationStatus.PENDING_VERIFICATION,
          verificationNote: null,
          verificationDecidedAt: decidedAt,
        })
        .where('id = :id AND "verificationStatus" = :from', { id, from: CompanyVerificationStatus.APPROVED })
        .execute();
      if (result.affected) {
        const record = await this.records.findOne({ where: { companyId: id } });
        if (record) {
          record.evidenceVerified = false;
          record.checklistComplete = isChecklistComplete({ ...record, evidenceVerified: false });
          record.legacyEvidenceReviewRequired = false;
          await this.records.save(record);
        }
        const actorId = actorUserId ?? saved.user?.id ?? null;
        await this.auditLogs.save(this.auditLogs.create({
          company: { id } as Company,
          user: actorId ? ({ id: actorId } as User) : null,
          action: 'company.verification_re_review_required',
          entityType: 'company',
          entityId: id,
          beforeData: { verificationStatus: CompanyVerificationStatus.APPROVED, ...before },
          afterData: {
            verificationStatus: CompanyVerificationStatus.PENDING_VERIFICATION,
            name: saved.name,
            companyNumber: saved.companyNumber,
            address: saved.address,
            reason: 'Core identity details changed after approval.',
          },
        }));
        await this.auditLogs.save(this.auditLogs.create({
          company: { id } as Company,
          user: actorId ? ({ id: actorId } as User) : null,
          action: 'company.verification_changed',
          entityType: 'company',
          entityId: id,
          beforeData: { verificationStatus: CompanyVerificationStatus.APPROVED, verificationNote: saved.verificationNote ?? null },
          afterData: { verificationStatus: CompanyVerificationStatus.PENDING_VERIFICATION, verificationNote: null },
        }));
      }
    }

    return this.findOne(id);
  }
}
