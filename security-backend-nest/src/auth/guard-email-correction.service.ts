import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditLogService } from '../audit-log/audit-log.service';
import { emailChangeEmail } from '../email/auth-email.templates';
import { TransactionalEmailService } from '../email/transactional-email.service';
import { GuardProfile } from '../guard-profile/entities/guard-profile.entity';
import { User, UserRole } from '../user/entities/user.entity';
import { UserService } from '../user/user.service';
import { canonicalEmail, emailsMatchInsensitive, trimEmail } from './email-normalize';
import {
  EMAIL_CORRECTION_VERIFICATION_METHODS,
  GuardEmailCorrection,
  type EmailCorrectionVerificationMethod,
} from './entities/guard-email-correction.entity';
import { VerificationTokenPurpose } from './entities/user-verification-token.entity';
import { AuthSessionService } from './auth-session.service';
import { JwtPayload } from './types/jwt-payload.type';
import { EMAIL_CHANGE_TTL_MS, UserVerificationTokenService } from './user-verification-token.service';
import { revokePushDevicesForUser } from '../welfare-push/push-device-lifecycle';

export const EMAIL_CORRECTION_MFA_REQUIRED =
  'Correcting a Guard email address needs a Platform Admin session signed in with two-step verification.';

export const INVALID_EMAIL_CHANGE_LINK =
  'This email correction link is invalid or has expired. Ask S4 support to send a new one.';

export const EMAIL_CORRECTION_CODES = {
  NOT_FOUND: 'GUARD_EMAIL_CORRECTION_NOT_FOUND',
  NOT_GUARD: 'GUARD_EMAIL_CORRECTION_NOT_GUARD',
  DELETED: 'GUARD_EMAIL_CORRECTION_DELETED',
  SAME_EMAIL: 'GUARD_EMAIL_CORRECTION_SAME_EMAIL',
  EMAIL_TAKEN: 'GUARD_EMAIL_CORRECTION_EMAIL_TAKEN',
  IDENTITY_NOT_CONFIRMED: 'GUARD_EMAIL_CORRECTION_IDENTITY_NOT_CONFIRMED',
  MFA_REQUIRED: 'MFA_REQUIRED',
} as const;

export type GuardEmailCorrectionLookup = {
  userId: number;
  guardId: number;
  fullName: string;
  email: string;
  siaLicenseNumber: string;
  isEmailVerified: boolean;
  emailVerificationRequired: boolean;
  status: string;
  pendingCorrection: GuardEmailCorrectionView | null;
};

export type GuardEmailCorrectionView = {
  id: number;
  userId: number;
  guardId: number;
  currentEmail: string;
  replacementEmail: string;
  verificationMethod: string;
  identityConfirmed: boolean;
  reason: string;
  status: string;
  initiatedByAdminId: number;
  expiresAt: string;
  completedAt: string | null;
  createdAt: string;
  isEmailVerified: boolean;
  siaLicenseNumber: string;
  fullName: string;
};

@Injectable()
export class GuardEmailCorrectionService {
  private readonly logger = new Logger('GuardEmailCorrection');

  constructor(
    private readonly dataSource: DataSource,
    private readonly users: UserService,
    private readonly tokens: UserVerificationTokenService,
    private readonly sessions: AuthSessionService,
    private readonly email: TransactionalEmailService,
    private readonly auditLog: AuditLogService,
  ) {}

  async lookup(admin: JwtPayload, query: string): Promise<GuardEmailCorrectionLookup[]> {
    this.assertAdminMfa(admin);
    const needle = query.trim();
    if (!needle) throw new BadRequestException('Enter an email address or a 16-digit SIA licence number.');

    const guards = this.dataSource.getRepository(GuardProfile);
    const matches: GuardProfile[] = [];

    if (/^\d{16}$/.test(needle)) {
      const bySia = await guards.findOne({ where: { siaLicenseNumber: needle } });
      if (bySia) matches.push(bySia);
    }

    const byEmail = await this.users.findAccountByEmail(needle);
    if (byEmail) {
      const profile = await guards.findOne({ where: { user: { id: byEmail.id } } });
      if (profile && !matches.some((row) => row.id === profile.id)) matches.push(profile);
    }

    if (!matches.length && needle.includes('@')) {
      const folded = await this.dataSource
        .getRepository(User)
        .createQueryBuilder('user')
        .where('LOWER(user.email) = LOWER(:email)', { email: trimEmail(needle) })
        .andWhere('user.deletionCompletedAt IS NULL')
        .getMany();
      for (const user of folded) {
        const profile = await guards.findOne({ where: { user: { id: user.id } } });
        if (profile && !matches.some((row) => row.id === profile.id)) matches.push(profile);
      }
    }

    const views: GuardEmailCorrectionLookup[] = [];
    for (const guard of matches) {
      if (guard.user.role !== UserRole.GUARD || guard.user.deletionCompletedAt) continue;
      views.push(await this.toLookup(guard));
    }
    return views;
  }

  async list(admin: JwtPayload): Promise<GuardEmailCorrectionView[]> {
    this.assertAdminMfa(admin);
    const rows = await this.dataSource.getRepository(GuardEmailCorrection).find({
      order: { id: 'DESC' },
      take: 100,
    });
    const views: GuardEmailCorrectionView[] = [];
    for (const row of rows) {
      views.push(await this.toView(row));
    }
    return views;
  }

  async initiate(
    admin: JwtPayload,
    input: {
      userId?: number;
      guardId?: number;
      replacementEmail: string;
      verificationMethod: EmailCorrectionVerificationMethod;
      identityConfirmed: boolean;
      reason: string;
    },
  ): Promise<GuardEmailCorrectionView> {
    this.assertAdminMfa(admin);
    if (input.identityConfirmed !== true) {
      throw new BadRequestException({
        code: EMAIL_CORRECTION_CODES.IDENTITY_NOT_CONFIRMED,
        message: 'Confirm that the Guard\'s identity was verified before starting an email correction.',
      });
    }
    if (!EMAIL_CORRECTION_VERIFICATION_METHODS.includes(input.verificationMethod)) {
      throw new BadRequestException('Choose how the Guard\'s identity was verified.');
    }
    const reason = input.reason.trim();
    if (!reason) throw new BadRequestException('Record why this email correction is needed.');

    const replacementEmail = canonicalEmail(input.replacementEmail);
    if (!replacementEmail) throw new BadRequestException('Enter a valid replacement email address.');

    const guard = await this.resolveGuard(input.userId, input.guardId);
    if (guard.user.deletionCompletedAt) {
      throw new ConflictException({
        code: EMAIL_CORRECTION_CODES.DELETED,
        message: 'This account has been deleted and its email cannot be corrected.',
      });
    }
    if (emailsMatchInsensitive(guard.user.email, replacementEmail)) {
      throw new BadRequestException({
        code: EMAIL_CORRECTION_CODES.SAME_EMAIL,
        message: 'The replacement email is the same as the address already on the account.',
      });
    }

    const taken = await this.users.findByEmailInsensitive(replacementEmail);
    if (taken && taken.id !== guard.user.id) {
      throw new ConflictException({
        code: EMAIL_CORRECTION_CODES.EMAIL_TAKEN,
        message: 'That email address is already registered to another S4 account.',
      });
    }

    const pendingSameReplacement = await this.dataSource.getRepository(GuardEmailCorrection).findOne({
      where: { replacementEmail, status: 'pending' },
    });
    if (pendingSameReplacement && pendingSameReplacement.userId !== guard.user.id) {
      throw new ConflictException({
        code: EMAIL_CORRECTION_CODES.EMAIL_TAKEN,
        message: 'That email address is already registered to another S4 account.',
      });
    }

    const issued = await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(GuardEmailCorrection)
        .createQueryBuilder()
        .update(GuardEmailCorrection)
        .set({ status: 'superseded' })
        .where('"userId" = :userId', { userId: guard.user.id })
        .andWhere(`"status" = 'pending'`)
        .execute();

      const correction = await manager.getRepository(GuardEmailCorrection).save(
        manager.getRepository(GuardEmailCorrection).create({
          userId: guard.user.id,
          guardProfileId: guard.id,
          replacementEmail,
          verificationMethod: input.verificationMethod,
          identityConfirmed: true,
          reason,
          status: 'pending',
          initiatedByAdminId: admin.sub,
          expiresAt: new Date(Date.now() + EMAIL_CHANGE_TTL_MS),
        }),
      );

      const token = await this.tokens.issue(
        guard.user.id,
        VerificationTokenPurpose.EMAIL_CHANGE,
        EMAIL_CHANGE_TTL_MS,
        manager,
        { targetEmail: replacementEmail },
      );
      await manager.getRepository(GuardEmailCorrection).update({ id: correction.id }, { tokenId: token.id });
      correction.tokenId = token.id;
      correction.expiresAt = token.expiresAt;
      return { correction, token };
    });

    void this.email.send(emailChangeEmail(replacementEmail, this.email.webAppUrl, issued.token.token));

    await this.auditLog.log({
      user: { id: admin.sub },
      action: 'admin.guard_email_correction_initiated',
      entityType: 'user',
      entityId: guard.user.id,
      afterData: {
        correctionId: issued.correction.id,
        targetUserId: guard.user.id,
        guardId: guard.id,
        tokenId: issued.token.id,
        verificationMethod: input.verificationMethod,
        reason,
        expiresAt: issued.token.expiresAt.toISOString(),
      },
    });

    return this.toView(issued.correction);
  }

  async confirm(presented: string) {
    const outcome = await this.dataSource.transaction(async (manager) => {
      const spent = await this.tokens.consume(manager, presented, VerificationTokenPurpose.EMAIL_CHANGE);
      if (!spent.ok) return { ok: false as const, reason: spent.reason };

      const token = spent.token;
      const users = manager.getRepository(User);
      const user = await users.findOne({ where: { id: token.userId } });
      if (!user || user.deletionCompletedAt || user.role !== UserRole.GUARD) {
        return { ok: false as const, reason: 'unknown' as const };
      }

      const corrections = manager.getRepository(GuardEmailCorrection);
      const pending = await corrections
        .createQueryBuilder('correction')
        .setLock('pessimistic_write')
        .where('correction.userId = :userId', { userId: user.id })
        .andWhere(`correction.status = 'pending'`)
        .orderBy('correction.id', 'DESC')
        .getOne();
      if (!pending) return { ok: false as const, reason: 'unknown' as const };
      if (pending.tokenId && pending.tokenId !== token.id) return { ok: false as const, reason: 'invalidated' as const };
      if (!token.targetEmail || !emailsMatchInsensitive(token.targetEmail, pending.replacementEmail)) {
        return { ok: false as const, reason: 'unknown' as const };
      }

      const replacementEmail = canonicalEmail(pending.replacementEmail);
      const taken = await users
        .createQueryBuilder('user')
        .setLock('pessimistic_write')
        .where('LOWER(user.email) = LOWER(:email)', { email: replacementEmail })
        .andWhere('user.id <> :id', { id: user.id })
        .getOne();
      if (taken) return { ok: false as const, reason: 'email_taken' as const };

      const profile = await manager.query(`SELECT "id", "userId", "siaLicenseNumber" FROM "guard_profiles" WHERE "id" = $1`, [
        pending.guardProfileId,
      ]);
      if (!profile[0] || Number(profile[0].userId) !== user.id) {
        return { ok: false as const, reason: 'unknown' as const };
      }

      await users.update(
        { id: user.id },
        { email: replacementEmail, isEmailVerified: true },
      );
      await this.tokens.invalidateOutstanding(user.id, null, manager);
      await this.sessions.revokeAllForUser(user.id, 'email_change', manager);
      await revokePushDevicesForUser(manager, user.id, 'email_change');
      await corrections.update(
        { id: pending.id },
        { status: 'completed', completedAt: new Date() },
      );

      await this.auditLog.logInTransaction(manager, {
        user: { id: pending.initiatedByAdminId },
        action: 'admin.guard_email_correction_completed',
        entityType: 'user',
        entityId: user.id,
        afterData: {
          correctionId: pending.id,
          targetUserId: user.id,
          guardId: pending.guardProfileId,
          tokenId: token.id,
          verificationMethod: pending.verificationMethod,
          reason: pending.reason,
          sessionsRevoked: true,
          revokedReason: 'email_change',
        },
      });

      return {
        ok: true as const,
        userId: user.id,
        guardId: pending.guardProfileId,
        siaLicenseNumber: String(profile[0].siaLicenseNumber),
        correctionId: pending.id,
      };
    });

    if (!outcome.ok) {
      this.logger.warn(JSON.stringify({ event: 'email_change_refused', reason: outcome.reason }));
      throw new BadRequestException(INVALID_EMAIL_CHANGE_LINK);
    }

    return {
      emailChanged: true,
      message: 'Your email address has been updated. Sign in to S4 with the new address.',
    };
  }

  private async resolveGuard(userId?: number, guardId?: number): Promise<GuardProfile> {
    const guards = this.dataSource.getRepository(GuardProfile);
    let guard: GuardProfile | null = null;
    if (guardId) guard = await guards.findOne({ where: { id: guardId } });
    else if (userId) guard = await guards.findOne({ where: { user: { id: userId } } });
    if (!guard) {
      throw new NotFoundException({
        code: EMAIL_CORRECTION_CODES.NOT_FOUND,
        message: 'No Guard account matches that identifier.',
      });
    }
    if (guard.user.role !== UserRole.GUARD) {
      throw new BadRequestException({
        code: EMAIL_CORRECTION_CODES.NOT_GUARD,
        message: 'Email correction is only available for Guard accounts.',
      });
    }
    if (userId && guard.user.id !== userId) {
      throw new BadRequestException('The Guard profile and user id do not match.');
    }
    return guard;
  }

  private async toLookup(guard: GuardProfile): Promise<GuardEmailCorrectionLookup> {
    const pending = await this.dataSource.getRepository(GuardEmailCorrection).findOne({
      where: { userId: guard.user.id, status: 'pending' },
      order: { id: 'DESC' },
    });
    return {
      userId: guard.user.id,
      guardId: guard.id,
      fullName: guard.fullName,
      email: guard.user.email,
      siaLicenseNumber: guard.siaLicenseNumber,
      isEmailVerified: guard.user.isEmailVerified === true,
      emailVerificationRequired: guard.user.emailVerificationRequired === true,
      status: guard.user.status,
      pendingCorrection: pending ? await this.toView(pending, guard) : null,
    };
  }

  private async toView(row: GuardEmailCorrection, known?: GuardProfile): Promise<GuardEmailCorrectionView> {
    const guard =
      known ??
      (await this.dataSource.getRepository(GuardProfile).findOne({ where: { id: row.guardProfileId } }));
    const user = guard?.user ?? (await this.dataSource.getRepository(User).findOne({ where: { id: row.userId } }));
    return {
      id: row.id,
      userId: row.userId,
      guardId: row.guardProfileId,
      currentEmail: user?.email ?? '',
      replacementEmail: row.replacementEmail,
      verificationMethod: row.verificationMethod,
      identityConfirmed: row.identityConfirmed,
      reason: row.reason,
      status: row.status,
      initiatedByAdminId: row.initiatedByAdminId,
      expiresAt: row.expiresAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      isEmailVerified: user?.isEmailVerified === true,
      siaLicenseNumber: guard?.siaLicenseNumber ?? '',
      fullName: guard?.fullName ?? '',
    };
  }

  private assertAdminMfa(admin: JwtPayload) {
    if (admin.role !== UserRole.ADMIN) throw new ForbiddenException('Platform Admin access is required.');
    if (admin.mfa !== true) {
      throw new ForbiddenException({
        code: EMAIL_CORRECTION_CODES.MFA_REQUIRED,
        message: EMAIL_CORRECTION_MFA_REQUIRED,
      });
    }
  }
}
