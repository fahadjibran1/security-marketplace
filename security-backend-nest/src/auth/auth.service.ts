import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { UserService } from '../user/user.service';
import { PublicRegistrationRole, RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { isCompanyRole, UserRole, UserStatus } from '../user/entities/user.entity';
import { CompanyService } from '../company/company.service';
import { GuardProfileService } from '../guard-profile/guard-profile.service';
import { CompanyStatus } from '../company/entities/company.entity';
import { GuardApprovalStatus } from '../guard-profile/entities/guard-profile.entity';
import { ClientPortalUserService } from '../client-portal-user/client-portal-user.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { AuthSessionService } from './auth-session.service';
import { AccountRecoveryService } from './account-recovery.service';
import { isUsablePasswordHash } from './password-policy';
import { AdminMfaService } from './admin-mfa.service';
import { DataSource, QueryFailedError } from 'typeorm';
import { CompanyMembership } from '../company-membership/entities/company-membership.entity';
import {
  CompanyMembershipRole,
  CompanyMembershipStatus,
  CompanyPermission,
  PATROL_PERMISSIONS,
  ROLE_PERMISSIONS,
} from '../company-membership/company-membership-types';

const DUPLICATE_SIA_MESSAGE = 'SIA licence number is already registered.';

/**
 * Returned (403) when the password is right but the address has not been verified yet. Carries a stable
 * code so the app can offer "resend verification email". Only reachable after the password check, so it
 * reveals nothing to someone who does not already hold the credentials.
 */
export const EMAIL_VERIFICATION_REQUIRED = {
  code: 'EMAIL_VERIFICATION_REQUIRED',
  message: 'Verify your email address before signing in to S4. Check your inbox for the verification link.',
} as const;

/** Whether this account may hold a session at all, beyond its status. */
export function mustVerifyEmail(user: { emailVerificationRequired?: boolean | null; isEmailVerified?: boolean | null }) {
  return user.emailVerificationRequired === true && user.isEmailVerified !== true;
}

function uniqueViolation(error: unknown) {
  if (!(error instanceof QueryFailedError)) return null;
  const driver = (error as QueryFailedError & { driverError?: { code?: string; constraint?: string; detail?: string } }).driverError;
  return driver?.code === '23505' ? driver : null;
}

export function isSiaUniqueViolation(error: unknown): boolean {
  const violation = uniqueViolation(error);
  if (!violation) return false;
  return (
    violation.constraint === 'UQ_ccb60d0042497e83f11cadf004d' ||
    violation.constraint === 'guard_profiles_siaLicenseNumber_key' ||
    /\(siaLicenseNumber\)=/i.test(violation.detail || '')
  );
}

function isEmailUniqueViolation(error: unknown): boolean {
  const violation = uniqueViolation(error);
  if (!violation) return false;
  return violation.constraint === 'users_email_key' || /\(email\)=/i.test(violation.detail || '');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UserService,
    private readonly jwtService: JwtService,
    private readonly companyService: CompanyService,
    private readonly guardProfileService: GuardProfileService,
    private readonly clientPortalUserService: ClientPortalUserService,
    private readonly auditLogService: AuditLogService,
    private readonly authSessionService: AuthSessionService,
    private readonly dataSource: DataSource,
    @InjectRepository(CompanyMembership)
    private readonly membershipRepo: Repository<CompanyMembership>,
    private readonly accountRecoveryService: AccountRecoveryService,
    private readonly adminMfa: AdminMfaService,
  ) {}

  async register(dto: RegisterDto) {
    const normalizedRole = this.normalizePublicRegistrationRole(dto.role);

    // Validate the complete self-service payload before creating any persistent records.
    if (isCompanyRole(normalizedRole)) {
      if (!dto.companyName || !dto.companyNumber || !dto.address || !dto.contactDetails) {
        throw new BadRequestException('Company fields are required for company role');
      }
    } else if (normalizedRole === UserRole.GUARD) {
      if (!dto.fullName || !dto.siaLicenseNumber || !dto.phone) {
        throw new BadRequestException('Guard fields are required for guard role');
      }
    }

    const normalizedSiaLicenseNumber =
      normalizedRole === UserRole.GUARD ? dto.siaLicenseNumber!.trim() : null;
    if (normalizedSiaLicenseNumber && !/^\d{16}$/.test(normalizedSiaLicenseNumber)) {
      throw new BadRequestException('SIA licence number must be exactly 16 numeric digits.');
    }

    // Account access is independent from profile/compliance vetting. Operational
    // eligibility remains enforced by ComplianceService at hire/assignment/shift.
    const userStatus = UserStatus.ACTIVE;
    let user: Awaited<ReturnType<UserService['create']>>;
    try {
      user = await this.dataSource.transaction(async (manager) => {
        if (
          normalizedSiaLicenseNumber &&
          await this.guardProfileService.findBySiaLicenseNumber(normalizedSiaLicenseNumber, manager)
        ) {
          throw new ConflictException(DUPLICATE_SIA_MESSAGE);
        }

        const createdUser = await this.usersService.create({
          email: dto.email.trim(),
          password: dto.password,
          role: normalizedRole,
          status: userStatus,
        }, manager);

        if (isCompanyRole(normalizedRole)) {
          await this.companyService.create({
            userId: createdUser.id,
            name: dto.companyName!,
            companyNumber: dto.companyNumber!,
            address: dto.address!,
            contactDetails: dto.contactDetails!,
            status: CompanyStatus.ONBOARDING,
            // verificationStatus: the entity and database default, pending_verification (SEC-PUBLIC-03).
          }, manager);
        }

        if (normalizedRole === UserRole.GUARD) {
          await this.guardProfileService.create({
            userId: createdUser.id,
            fullName: dto.fullName!.trim(),
            siaLicenseNumber: normalizedSiaLicenseNumber!,
            phone: dto.phone!.trim(),
            locationSharingEnabled: false,
            status: GuardApprovalStatus.PENDING,
            approvalStatus: GuardApprovalStatus.PENDING,
            isApproved: false,
          }, manager);
        }

        return createdUser;
      });
    } catch (error) {
      if (isSiaUniqueViolation(error)) throw new ConflictException(DUPLICATE_SIA_MESSAGE);
      if (isEmailUniqueViolation(error)) throw new ConflictException('Email already exists');
      throw error;
    }

    // A new self-registered account proves control of its address before it may sign in, so no session
    // is issued here. Sending is best-effort: the account holder can request another link.
    try {
      await this.accountRecoveryService.sendVerification(user);
    } catch {
      // The account exists either way; "resend verification" recovers a failed first send.
    }

    return {
      verificationRequired: true,
      email: user.email,
      message: 'Your S4 account has been created. Check your email for a link to verify your address, then sign in.',
    };
  }

  async login(dto: LoginDto, isMobileClient = false) {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user) throw new UnauthorizedException('Invalid credentials');

    // A deleted account's hash is a non-bcrypt sentinel: no password can ever match it.
    const valid = isUsablePasswordHash(user.passwordHash) && (await bcrypt.compare(dto.password, user.passwordHash));
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    if (user.status !== UserStatus.ACTIVE || user.deletionCompletedAt) {
      throw new ForbiddenException(`Account status ${user.status} is not allowed to log in`);
    }
    if (mustVerifyEmail(user)) throw new ForbiddenException(EMAIL_VERIFICATION_REQUIRED);

    // Platform Admin two-step verification: an enrolled admin (or, with PLATFORM_ADMIN_MFA_REQUIRED on, an unenrolled
    // one) gets a short-lived, single-purpose token instead of a session. Every other role never reaches this.
    if (user.role === UserRole.ADMIN) {
      const secondStep = await this.adminMfa.loginGate(user);
      if (secondStep) return secondStep;
    }

    return this.issueSession(user, isMobileClient);
  }

  /**
   * The session a completed two-step sign-in (POST /auth/mfa/verify) or enrolment (POST /auth/mfa/totp/confirm)
   * receives: exactly the response POST /auth/login gives, with the `mfa` claim in the access token. The account is
   * re-checked here because the second step can arrive minutes after the password was.
   */
  async completeAdminMfaSignIn(userId: number, isMobileClient = false) {
    const user = await this.usersService.findById(userId).catch(() => null);
    if (!user || user.role !== UserRole.ADMIN) throw new UnauthorizedException('Invalid credentials');
    if (user.status !== UserStatus.ACTIVE || user.deletionCompletedAt) {
      throw new ForbiddenException(`Account status ${user.status} is not allowed to log in`);
    }
    if (mustVerifyEmail(user)) throw new ForbiddenException(EMAIL_VERIFICATION_REQUIRED);
    return this.issueSession(user, isMobileClient, { mfa: true });
  }

  private async issueSession(
    user: { id: number; email: string; role: UserRole; status: UserStatus },
    isMobileClient: boolean,
    claims: { mfa?: true } = {},
  ) {
    await this.usersService.updateLastLogin(user.id);
    const signed = await this.signToken(user.id, user.email, user.role, user.status, claims);

    // Only the mobile app gets a renewable session. Web keeps today's response exactly.
    if (!isMobileClient) return signed;

    const session = await this.authSessionService.create(user.id);
    return {
      ...signed,
      refreshToken: session.refreshToken,
      refreshExpiresAt: session.expiresAt.toISOString(),
    };
  }

  /**
   * Exchange a renewable session for a fresh access token. The presented token is rotated, so the
   * caller must persist the returned one — the old token is dead the moment this returns.
   */
  async refresh(refreshToken: string) {
    const { userId, issued } = await this.authSessionService.rotate(refreshToken);

    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('Session is no longer valid');
    if (user.status !== UserStatus.ACTIVE || user.deletionCompletedAt || mustVerifyEmail(user)) {
      // A suspended, deleted or unverified account must not be able to keep renewing its way back in.
      await this.authSessionService.revokeAllForUser(userId, 'reuse_detected');
      throw new UnauthorizedException('Session is no longer valid');
    }

    // A Platform Admin's renewed token keeps its two-step claim; an unenrolled admin cannot renew while the rollout
    // flag requires enrolment. No other role reaches this.
    const claims = user.role === UserRole.ADMIN ? await this.adminMfa.refreshClaims(user) : {};
    const signed = await this.signToken(user.id, user.email, user.role, user.status, claims);
    return {
      ...signed,
      refreshToken: issued.refreshToken,
      refreshExpiresAt: issued.expiresAt.toISOString(),
    };
  }

  async logout(userId: number, refreshToken?: string) {
    if (refreshToken) await this.authSessionService.revoke(refreshToken, userId);
    return { loggedOut: true };
  }

  async clientLogin(dto: LoginDto) {
    const clientUser = await this.clientPortalUserService.findByEmail(dto.email);
    if (!clientUser) throw new UnauthorizedException('Invalid credentials');

    // A deleted client portal login carries the deletion sentinel, which no password can match.
    const valid = isUsablePasswordHash(clientUser.passwordHash) && (await bcrypt.compare(dto.password, clientUser.passwordHash));
    if (!valid) throw new UnauthorizedException('Invalid credentials');
    if (!clientUser.isActive) {
      throw new ForbiddenException('Client portal access is disabled for this account');
    }

    await this.clientPortalUserService.updateLastLogin(clientUser.id);
    await this.auditLogService.log({
      company: { id: clientUser.client.company.id },
      user: null,
      action: 'client_portal_user.login',
      entityType: 'client_portal_user',
      entityId: clientUser.id,
      afterData: {
        clientId: clientUser.client.id,
        email: clientUser.email,
        role: clientUser.role,
      },
    });

    return this.signClientToken(clientUser.id, clientUser.email, clientUser.role, clientUser.client.id);
  }

  /**
   * Compute the effective Company permissions for a user, using the live
   * company_memberships row. Called at login time and by /auth/me so the
   * client always receives up-to-date permissions.
   *
   * Resolution mirrors CompanyMembershipService.resolveCompanyContext:
   *  - ACTIVE membership found → use its membershipRole's permission set
   *  - No membership row, legacy COMPANY/COMPANY_ADMIN role → OWNER permissions
   *  - All other cases → empty (no company permissions)
   *
   * Never throws — returns [] on any unexpected error (fail-safe for auth flow).
   */
  /**
   * Patrol Management (Migration 68): the patrols.* permissions are only listed while the company's patrolsEnabled
   * switch is on, so with it off the session (and so every client) is exactly as before Patrols existed. Display only:
   * every patrol route re-checks the switch and the permission on the server. Fails closed for patrols alone: if the
   * switch cannot be read, only the patrol permissions are withheld.
   */
  private async withPatrolSwitch(permissions: string[], where: string, value: number): Promise<string[]> {
    if (!permissions.some((p) => (PATROL_PERMISSIONS as readonly string[]).includes(p))) return permissions;
    let enabled = false;
    try {
      const [row] = await this.dataSource.query(`SELECT "patrolsEnabled" FROM "companies" WHERE ${where} ORDER BY "id" LIMIT 1`, [value]);
      enabled = row?.patrolsEnabled === true;
    } catch {
      enabled = false;
    }
    return enabled ? permissions : permissions.filter((p) => !(PATROL_PERMISSIONS as readonly string[]).includes(p));
  }

  async computeCompanyPermissions(userId: number, userRole: UserRole): Promise<string[]> {
    if (!isCompanyRole(userRole)) return [];

    try {
      const membership = await this.membershipRepo.findOne({
        where: { userId, status: CompanyMembershipStatus.ACTIVE },
      });

      if (membership) {
        const permissions = Array.from(ROLE_PERMISSIONS[membership.membershipRole] ?? []) as string[];
        // Live Shift Amendments: a Control Room member individually authorised by an Owner or Admin
        // (company_memberships.canAmendShifts) may propose / withdraw extensions and record verbal agreement, so the
        // client can show those actions. Display only: every route re-checks the authorisation on the server.
        if (membership.membershipRole === CompanyMembershipRole.CONTROL_ROOM && membership.canAmendShifts) {
          for (const p of [CompanyPermission.SHIFTS_AMEND, CompanyPermission.SHIFTS_AMEND_RECORD_AGREEMENT]) {
            if (!permissions.includes(p)) permissions.push(p);
          }
        }
        // Manual attendance (Migration 67): a Control Room member individually authorised by an Owner or Admin
        // (company_memberships.canManageAttendance) may record a Book On / Book Off and correct a recorded time.
        // Display only: every manual attendance route re-checks the authorisation on the server.
        if (membership.membershipRole === CompanyMembershipRole.CONTROL_ROOM && membership.canManageAttendance) {
          if (!permissions.includes(CompanyPermission.ATTENDANCE_MANAGE)) permissions.push(CompanyPermission.ATTENDANCE_MANAGE);
        }
        return this.withPatrolSwitch(permissions, `"id" = $1`, membership.companyId);
      }

      // Legacy fallback: pre-P1I owner accounts with no membership row
      if (userRole === UserRole.COMPANY || userRole === UserRole.COMPANY_ADMIN) {
        return this.withPatrolSwitch(Array.from(ROLE_PERMISSIONS[CompanyMembershipRole.OWNER]) as string[], `"userId" = $1`, userId);
      }
    } catch {
      // Fail-safe: never break authentication due to a permissions lookup error
    }

    return [];
  }

  /**
   * Build the user-facing session object for the authenticated user.
   * Used by /auth/me to return a fresh session user without re-issuing a JWT.
   */
  async getCurrentUser(userId: number, userRole: UserRole) {
    const companyProfile = isCompanyRole(userRole)
      ? await this.companyService.findByUserId(userId)
      : null;
    const guardProfile = userRole === UserRole.GUARD
      ? await this.guardProfileService.findByUserId(userId)
      : null;
    const companyPermissions = await this.computeCompanyPermissions(userId, userRole);

    return {
      id: userId,
      email: (await this.usersService.findById(userId))?.email ?? '',
      role: userRole,
      companyId: companyProfile?.id,
      guardId: guardProfile?.id,
      ...(companyPermissions.length > 0 ? { companyPermissions } : {}),
    };
  }

  private normalizePublicRegistrationRole(role: PublicRegistrationRole): UserRole {
    switch (role) {
      case PublicRegistrationRole.COMPANY:
      case PublicRegistrationRole.COMPANY_ADMIN:
        return UserRole.COMPANY_ADMIN;
      case PublicRegistrationRole.GUARD:
        return UserRole.GUARD;
      default:
        throw new BadRequestException('Role is not available for public registration');
    }
  }

  private async signToken(userId: number, email: string, role: UserRole, status: UserStatus, claims: { mfa?: true } = {}) {
    const companyProfile =
      isCompanyRole(role) ? await this.companyService.findByUserId(userId) : null;
    const guardProfile =
      role === UserRole.GUARD ? await this.guardProfileService.findByUserId(userId) : null;
    const companyPermissions = await this.computeCompanyPermissions(userId, role);

    // `mfa` only ever appears on a Platform Admin token issued through two-step verification (JwtStrategy requires it
    // for an enrolled admin). Every other payload is exactly as before.
    const payload = { sub: userId, email, role, status, principalType: 'user' as const, ...(claims.mfa ? { mfa: true as const } : {}) };
    return {
      accessToken: this.jwtService.sign(payload),
      user: {
        id: userId,
        email,
        role,
        status,
        companyId: companyProfile?.id,
        guardId: guardProfile?.id,
        ...(companyPermissions.length > 0 ? { companyPermissions } : {}),
      }
    };
  }

  private signClientToken(
    clientPortalUserId: number,
    email: string,
    role: UserRole.CLIENT_ADMIN | UserRole.CLIENT_VIEWER,
    clientId: number,
  ) {
    const payload = {
      sub: clientPortalUserId,
      email,
      role,
      status: 'active' as const,
      principalType: 'client_portal' as const,
      clientId,
    };
    return {
      accessToken: this.jwtService.sign(payload),
      user: {
        id: clientPortalUserId,
        email,
        role,
        status: 'active',
        clientId,
      },
    };
  }
}
