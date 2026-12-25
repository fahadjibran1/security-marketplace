/**
 * S4-002 Platform Admin operational overview and Guard list visibility.
 *
 * No database. Counts are proven against a mocked DataSource; Guard list filters and the admin DTO
 * are proven against in-memory profiles; route protection is proven from controller metadata and a
 * Nest testing module with JwtAuthGuard / RolesGuard.
 */
import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AdminOverviewController } from '../src/admin-overview/admin-overview.controller';
import { AdminOverviewService } from '../src/admin-overview/admin-overview.service';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { matchesAdminGuardListFilter } from '../src/guard-profile/admin-guard-list';
import { ADMIN_GUARD_LIST_FILTERS, AdminGuardListQueryDto } from '../src/guard-profile/dto/admin-guard-list-query.dto';
import { toAdminDto } from '../src/guard-profile/dto/guard-profile-response.mappers';
import { GuardApprovalStatus, GuardAvailability, GuardProfile } from '../src/guard-profile/entities/guard-profile.entity';
import { hasSiaLicence, isAdminGuardProfileComplete } from '../src/guard-profile/guard-profile-completeness';
import { UserRole, UserStatus } from '../src/user/entities/user.entity';

const backend = (file: string) => readFileSync(resolve(__dirname, '../src', file), 'utf8');

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

function guard(overrides: Record<string, unknown> = {}): GuardProfile {
  return {
    id: 1,
    fullName: 'Alex Guard',
    phone: '07700900000',
    locationSharingEnabled: false,
    approvalStatus: GuardApprovalStatus.APPROVED,
    isApproved: true,
    status: 'approved',
    availability: GuardAvailability.AVAILABLE,
    siaLicenseNumber: '1234567890123456',
    siaExpiryDate: '2030-01-01',
    rightToWorkStatus: 'permanent',
    rightToWorkExpiryDate: null,
    notes: null,
    user: {
      id: 10,
      email: 'alex.guard@example.test',
      status: UserStatus.ACTIVE,
      role: UserRole.GUARD,
      isEmailVerified: true,
      lastLoginAt: null,
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    },
    ...overrides,
  } as unknown as GuardProfile;
}

async function main() {
  await test('complete profile requires name, phone, SIA, SIA expiry and right-to-work', () => {
    assert.equal(isAdminGuardProfileComplete(guard()), true);
    assert.equal(hasSiaLicence(guard()), true);
    assert.equal(isAdminGuardProfileComplete(guard({ siaLicenseNumber: '  ' })), false);
    assert.equal(hasSiaLicence(guard({ siaLicenseNumber: '' })), false);
    assert.equal(isAdminGuardProfileComplete(guard({ siaExpiryDate: null })), false);
    assert.equal(isAdminGuardProfileComplete(guard({ rightToWorkStatus: 'time_limited', rightToWorkExpiryDate: null })), false);
    assert.equal(isAdminGuardProfileComplete(guard({ rightToWorkStatus: 'time_limited', rightToWorkExpiryDate: '2027-01-01' })), true);
  });

  await test('admin Guard list filters match unverified, incomplete, pending, active and suspended', () => {
    const unverified = guard({ user: { ...guard().user, isEmailVerified: false } });
    const incomplete = guard({ siaExpiryDate: null });
    const pending = guard({ approvalStatus: GuardApprovalStatus.PENDING, user: { ...guard().user, status: UserStatus.PENDING } });
    const suspended = guard({ approvalStatus: GuardApprovalStatus.SUSPENDED });
    assert.equal(matchesAdminGuardListFilter(guard(), 'all'), true);
    assert.equal(matchesAdminGuardListFilter(unverified, 'unverified_email'), true);
    assert.equal(matchesAdminGuardListFilter(guard(), 'unverified_email'), false);
    assert.equal(matchesAdminGuardListFilter(incomplete, 'incomplete_profile'), true);
    assert.equal(matchesAdminGuardListFilter(pending, 'pending'), true);
    assert.equal(matchesAdminGuardListFilter(guard(), 'active'), true);
    assert.equal(matchesAdminGuardListFilter(pending, 'active'), false);
    assert.equal(matchesAdminGuardListFilter(suspended, 'suspended'), true);
  });

  await test('toAdminDto exposes email verification, registration date, SIA and profile completeness', () => {
    const dto = toAdminDto(guard({ siaLicenseNumber: '', siaExpiryDate: null }));
    assert.equal(dto.isEmailVerified, true);
    assert.equal(dto.createdAt.toISOString(), '2026-01-02T00:00:00.000Z');
    assert.equal(dto.hasSia, false);
    assert.equal(dto.profileComplete, false);
    assert.equal(dto.approvalStatus, GuardApprovalStatus.APPROVED);
    assert.equal(dto.user.isEmailVerified, true);
    assert.equal('passwordHash' in (dto.user as object), false);
  });

  await test('GET /admin/overview controller uses Platform Admin JWT, roles and ADMIN-only access', () => {
    const source = backend('admin-overview/admin-overview.controller.ts');
    assert.match(source, /@Controller\('admin\/overview'\)/);
    assert.match(source, /@UseGuards\(JwtAuthGuard, RolesGuard\)/);
    assert.match(source, /@Roles\(UserRole\.ADMIN\)/);
    const strategy = backend('auth/jwt.strategy.ts');
    assert.match(strategy, /assertSessionAllowed/);
    const service = backend('admin-overview/admin-overview.service.ts');
    assert.doesNotMatch(service, /u\.email|g\."fullName"|siaLicenseNumber AS/);
    assert.match(service, /demoCompanyId/);
    assert.match(service, /isDemo/);
  });

  await test('overview service returns privacy-safe operational and demonstration counts', async () => {
    const queries: string[] = [];
    const dataSource = {
      query: async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM guard_profiles g') && sql.includes('emailVerified')) {
          return [
            { demo: false, total: 4, emailVerified: 3, emailUnverified: 1, active: 2, suspended: 1, rejected: 0, pendingApproval: 1, incompleteProfiles: 1, siaExpiringWithin30Days: 1, siaExpired: 0, rtwExpiringWithin30Days: 0, rtwExpired: 1 },
            { demo: true, total: 1, emailVerified: 1, emailUnverified: 0, active: 1, suspended: 0, rejected: 0, pendingApproval: 0, incompleteProfiles: 0, siaExpiringWithin30Days: 0, siaExpired: 0, rtwExpiringWithin30Days: 0, rtwExpired: 0 },
          ];
        }
        if (sql.includes('deletionRequestedAt')) {
          return [{ demo: false, accountDeletionRequests: 2 }];
        }
        if (sql.includes('emailVerificationRequired')) {
          return [{ demo: false, unverifiedAccountsOlderThan24h: 1 }];
        }
        if (sql.includes('FROM companies c') && sql.includes('pendingVerification')) {
          return [
            { demo: false, total: 3, pendingVerification: 1, approved: 2, rejected: 0, suspended: 0, onboarding: 1 },
            { demo: true, total: 1, pendingVerification: 0, approved: 1, rejected: 0, suspended: 0, onboarding: 0 },
          ];
        }
        if (sql.includes('FROM guard_screenings s')) {
          return [{ demo: false, screeningNeedsReview: 2, screeningAwaitingReview: 1, screeningUnderReview: 1, screeningRequiresAttention: 1 }];
        }
        return [];
      },
    };
    const overview = await new AdminOverviewService(dataSource as never).getOverview();
    assert.equal(overview.operational.guards.total, 4);
    assert.equal(overview.operational.guards.emailUnverified, 1);
    assert.equal(overview.operational.guards.incompleteProfiles, 1);
    assert.equal(overview.operational.companies.pendingVerification, 1);
    assert.equal(overview.operational.companies.onboarding, 1);
    assert.equal(overview.operational.queues.companyVerificationOutstanding, 1);
    assert.equal(overview.operational.queues.screeningNeedsReview, 2);
    assert.equal(overview.operational.queues.siaExpiringWithin30Days, 1);
    assert.equal(overview.operational.queues.rtwExpired, 1);
    assert.equal(overview.operational.queues.accountDeletionRequests, 2);
    assert.equal(overview.operational.queues.unverifiedAccountsOlderThan24h, 1);
    assert.equal(overview.demonstration.guards.total, 1);
    assert.equal(overview.demonstration.companies.total, 1);
    const serialised = JSON.stringify(overview);
    assert.doesNotMatch(serialised, /@|SIA-|07700|password|licenceNumber/i);
    assert.equal(queries.length, 5);
    for (const sql of queries) {
      assert.match(sql, /COUNT\(/);
      assert.doesNotMatch(sql, /SELECT\s+\*/i);
    }
  });

  await test('admin Guard list query accepts only the documented filters', async () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
    for (const filter of ADMIN_GUARD_LIST_FILTERS) {
      const parsed = await pipe.transform({ filter }, { type: 'query', metatype: AdminGuardListQueryDto });
      assert.equal(parsed.filter, filter);
    }
    let rejected = false;
    try {
      await pipe.transform({ filter: 'deleted' }, { type: 'query', metatype: AdminGuardListQueryDto });
    } catch {
      rejected = true;
    }
    assert.equal(rejected, true);
  });

  await test('GET /guards admin branch applies the list filter; company branch stays unfiltered', () => {
    const source = backend('guard-profile/guard-profile.controller.ts');
    assert.match(source, /findAllForAdmin\(query\.filter\)/);
    assert.match(source, /findAllForCompanyUser/);
    assert.match(source, /AdminGuardListQueryDto/);
  });

  let app: INestApplication | undefined;
  await test('GET /admin/overview is 200 for Platform Admin, 403 for Guard, 401 without a session', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AdminOverviewController],
      providers: [
        RolesGuard,
        {
          provide: AdminOverviewService,
          useValue: {
            getOverview: async () => ({
              generatedAt: '2026-12-25T00:00:00.000Z',
              operational: { guards: { total: 0 }, companies: { total: 0 }, queues: {} },
              demonstration: { guards: { total: 0 }, companies: { total: 0 }, queues: {} },
            }),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: { switchToHttp: () => { getRequest: () => { headers: Record<string, string>; user?: unknown } } }) => {
          const req = context.switchToHttp().getRequest();
          const role = req.headers['x-test-role'];
          if (!role) throw new UnauthorizedException('Authentication required');
          req.user = { sub: 1, email: 'admin@example.test', role, status: 'active', principalType: 'user', mfa: true };
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string') throw new Error('No test port');
    const base = `http://127.0.0.1:${address.port}`;

    const admin = await fetch(`${base}/admin/overview`, { headers: { 'x-test-role': UserRole.ADMIN } });
    assert.equal(admin.status, 200);
    const body = await admin.json();
    assert.equal(body.operational.guards.total, 0);

    const guardRes = await fetch(`${base}/admin/overview`, { headers: { 'x-test-role': UserRole.GUARD } });
    assert.equal(guardRes.status, 403);

    const anon = await fetch(`${base}/admin/overview`);
    assert.equal(anon.status, 401);
  });

  if (app) await app.close();
  console.log(JSON.stringify({ event: 'admin_overview_tests_passed', tests: passed }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
