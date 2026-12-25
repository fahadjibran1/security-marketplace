import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { EntityManager, Repository } from 'typeorm';
import { canonicalEmail, trimEmail } from '../auth/email-normalize';
import { CreateUserDto } from './dto/create-user.dto';
import { User, UserStatus } from './entities/user.entity';

@Injectable()
export class UserService {
  constructor(@InjectRepository(User) private readonly usersRepo: Repository<User>) {}

  async create(dto: CreateUserDto, manager?: EntityManager): Promise<User> {
    const repo = manager?.getRepository(User) ?? this.usersRepo;
    const email = canonicalEmail(dto.email);
    const existing = await this.findByEmailInsensitive(email, repo);
    if (existing) {
      throw new ConflictException('Email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = repo.create({
      email,
      passwordHash,
      role: dto.role,
      status: dto.status ?? UserStatus.PENDING,
    });
    return repo.save(user);
  }

  async findByEmail(email: string): Promise<User | null> {
    const found = await this.findAccountByEmail(email);
    if (!found) return null;
    return this.usersRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id: found.id })
      .getOne();
  }

  /**
   * Exact trimmed match first, then a unique case-insensitive match so mixed-case rows already in the
   * database still sign in, without treating two different mixed-case rows as the same account.
   */
  async findAccountByEmail(email: string, repo: Repository<User> = this.usersRepo): Promise<User | null> {
    const trimmed = trimEmail(email);
    if (!trimmed) return null;
    const exact = await repo.findOne({ where: { email: trimmed } });
    if (exact) return exact;
    const folded = await repo
      .createQueryBuilder('user')
      .where('LOWER(user.email) = LOWER(:email)', { email: trimmed })
      .limit(2)
      .getMany();
    return folded.length === 1 ? folded[0] : null;
  }

  async findByEmailInsensitive(email: string, repo: Repository<User> = this.usersRepo): Promise<User | null> {
    const trimmed = trimEmail(email);
    if (!trimmed) return null;
    return repo
      .createQueryBuilder('user')
      .where('LOWER(user.email) = LOWER(:email)', { email: trimmed })
      .getOne();
  }

  async findById(id: number): Promise<User> {
    const user = await this.usersRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateLastLogin(id: number): Promise<void> {
    await this.usersRepo.update(id, {
      lastLoginAt: new Date(),
    });
  }

  /**
   * The account a recovery request (password reset, verification resend) refers to. An exact match
   * wins; otherwise a case-insensitive match is used only when it is unambiguous. Deleted accounts are
   * never returned — their address has already been replaced, but this makes it explicit.
   */
  async findForRecovery(email: string): Promise<User | null> {
    const found = await this.findAccountByEmail(email);
    if (!found || found.deletionCompletedAt) return null;
    return found;
  }

  async updateStatus(id: number, status: UserStatus): Promise<void> {
    // A deleted account is anonymised for good: no path may re-activate it.
    await this.usersRepo
      .createQueryBuilder()
      .update(User)
      .set({ status })
      .where('id = :id', { id })
      .andWhere('"deletionCompletedAt" IS NULL')
      .execute();
  }
}
