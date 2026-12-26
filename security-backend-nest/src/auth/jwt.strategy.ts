import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayload } from './types/jwt-payload.type';
import { ClientPortalUserService } from '../client-portal-user/client-portal-user.service';
import { UserRole, UserStatus } from '../user/entities/user.entity';
import { AdminMfaService } from './admin-mfa.service';
import { AccountRecoveryService } from './account-recovery.service';
import { mustVerifyEmail } from './auth.service';

/**
 * Only "this account does not exist" means the token's subject is gone. Any other failure — a
 * database or connection-pool timeout above all — is NOT an authentication result and must not be
 * reported as 401: the web and mobile clients treat 401 as an expired session, try to renew it and
 * then sign the person out. Rethrown, it surfaces as a server error and the session survives.
 */
function absentIfNotFound(error: unknown): null {
  if (error instanceof NotFoundException) return null;
  throw error;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly clientPortalUserService: ClientPortalUserService,
    private readonly accountRecoveryService: AccountRecoveryService,
    private readonly adminMfa: AdminMfaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET', 'super-secret-change-me')
    });
  }

  async validate(payload: JwtPayload & { iat?: number; purpose?: unknown }): Promise<JwtPayload> {
    // A single-purpose token (two-step challenge or enrolment) is never a session. Those are signed with their own
    // derived keys and so do not verify here at all; this refuses one regardless.
    if (payload.purpose !== undefined) throw new UnauthorizedException('Authentication required');

    if (payload.principalType === 'client_portal') {
      const clientUser = await this.clientPortalUserService.findById(payload.sub).catch(absentIfNotFound);
      if (!clientUser || !clientUser.isActive) {
        throw new UnauthorizedException('Client portal user not found');
      }

      return {
        sub: clientUser.id,
        email: clientUser.email,
        role: clientUser.role,
        status: 'active',
        principalType: 'client_portal',
        clientId: clientUser.client.id,
      };
    }

    // The account and its last password reset in one round trip (see findSessionSubject).
    const { user, lastPasswordResetAt: resetAt } = await this.accountRecoveryService.findSessionSubject(payload.sub);
    if (!user || user.status !== UserStatus.ACTIVE || user.deletionCompletedAt || mustVerifyEmail(user)) {
      throw new UnauthorizedException('User not found');
    }

    // An email correction rewrites users.email. Access tokens issued for the previous address must stop
    // working immediately, including web sessions that hold only an access token.
    if (typeof payload.email === 'string' && payload.email !== user.email) {
      throw new UnauthorizedException('Session is no longer valid');
    }

    // A password reset ends every session, including web sessions that hold only an access token: a
    // token signed before the reset is no longer honoured. Compared at whole-second precision because
    // that is all iat carries, so a token signed in the same second as the reset is still accepted.
    if (resetAt && typeof payload.iat === 'number' && payload.iat < Math.floor(resetAt.getTime() / 1000)) {
      throw new UnauthorizedException('Session is no longer valid');
    }

    // Platform Admin two-step verification (no other role is touched): an enrolled admin's token must carry the `mfa`
    // claim, and with PLATFORM_ADMIN_MFA_REQUIRED on an unenrolled admin holds no usable session.
    if (user.role === UserRole.ADMIN) await this.adminMfa.assertSessionAllowed(user, payload);

    return {
      sub: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      principalType: 'user',
      // Platform Admin only: whether this session was signed in with two-step verification, so a route can insist on it
      // (the demonstration designation does) whatever the rollout flag says. Never present for any other role.
      ...(user.role === UserRole.ADMIN && payload.mfa === true ? { mfa: true as const } : {}),
    };
  }
}
