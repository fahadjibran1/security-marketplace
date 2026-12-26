import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { CompanyApprovalInterceptor } from './company/company-approval.interceptor';
import { GuardResponsePrivacyInterceptor } from './common/privacy/guard-response-privacy';
import { CompanyVerificationModule } from './company/verification/company-verification.module';
import { DemonstrationModule } from './company/demonstration/demonstration.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { AccountDeletionAdminModule } from './auth/account-deletion-admin.module';
import { GuardEmailCorrectionAdminModule } from './auth/guard-email-correction-admin.module';
import { AdminOverviewModule } from './admin-overview/admin-overview.module';
import { CompanyModule } from './company/company.module';
import { GuardProfileModule } from './guard-profile/guard-profile.module';
import { JobModule } from './job/job.module';
import { JobApplicationModule } from './job-application/job-application.module';
import { AssignmentModule } from './assignment/assignment.module';
import { ShiftModule } from './shift/shift.module';
import { TimesheetModule } from './timesheet/timesheet.module';
import { UserModule } from './user/user.module';
import { JobSlotModule } from './job-slot/job-slot.module';
import { JobMatchModule } from './job-match/job-match.module';
import { CompanyGuardModule } from './company-guard/company-guard.module';
import { MatchingModule } from './matching/matching.module';
import { AttendanceModule } from './attendance/attendance.module';
import { IncidentModule } from './incident/incident.module';
import { SiteModule } from './site/site.module';
import { SafetyAlertModule } from './safety-alert/safety-alert.module';
import { DailyLogModule } from './daily-log/daily-log.module';
import { AttachmentModule } from './attachment/attachment.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { NotificationModule } from './notification/notification.module';
import { ClientModule } from './client/client.module';
import { ClientPortalModule } from './client-portal/client-portal.module';
import { ClientPortalUserModule } from './client-portal-user/client-portal-user.module';
import { ContractPricingModule } from './contract-pricing/contract-pricing.module';
import { InvoiceBatchModule } from './invoice-batch/invoice-batch.module';
import { PayrollBatchModule } from './payroll-batch/payroll-batch.module';
import { ReportModule } from './report/report.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { PayRuleModule } from './pay-rule/pay-rule.module';
import { ComplianceModule } from './compliance/compliance.module';
import { AvailabilityModule } from './availability/availability.module';
import { LeaveModule } from './leave/leave.module';
import { CoverageModule } from './coverage/coverage.module';
import { FinanceModule } from './finance/finance.module';
import { HealthController } from './health.controller';
import { buildNestTypeOrmOptions } from './database/typeorm.config';
import { buildConnectRetryPolicy, readConnectRetryConfig } from './database/connect-retry';
import { enableGraphLoading } from './database/eager-graph';
import { DataSource } from 'typeorm';
import { PoolDiagnosticsService } from './database/pool-diagnostics/pool-diagnostics.service';
import { validateRuntimeEnv } from './config/runtime-env';
import { ScreeningModule } from './screening/screening.module';
import { GuardPersonnelModule } from './guard-personnel/guard-personnel.module';
import { ClientWeeklyApprovalModule } from './client-weekly-approval/client-weekly-approval.module';
import { CompanyMembershipModule } from './company-membership/company-membership.module';
import { RotaSlotModule } from './rota-slot/rota-slot.module';
import { ShiftAmendmentModule } from './shift-amendment/shift-amendment.module';
import { WelfarePushModule } from './welfare-push/welfare-push.module';
import { OperationsModule } from './operations/operations.module';
import { PatrolModule } from './patrol/patrol.module';
import { CompanyStaffModule } from './company-staff/company-staff.module';
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateRuntimeEnv }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...buildNestTypeOrmOptions({
          DATABASE_POOLER_URL: config.get<string>('DATABASE_POOLER_URL'),
          DATABASE_URL: config.get<string>('DATABASE_URL'),
          DATABASE_SSL: config.get<string>('DATABASE_SSL'),
          DATABASE_CA_CERT: config.get<string>('DATABASE_CA_CERT'),
          NODE_ENV: config.get<string>('NODE_ENV'),
          DATABASE_SYNCHRONIZE: config.get<string>('DATABASE_SYNCHRONIZE'),
          DATABASE_HOST: config.get<string>('DATABASE_HOST'),
          DATABASE_PORT: config.get<string>('DATABASE_PORT'),
          DATABASE_USER: config.get<string>('DATABASE_USER'),
          DATABASE_PASSWORD: config.get<string>('DATABASE_PASSWORD'),
          DATABASE_NAME: config.get<string>('DATABASE_NAME'),
          DATABASE_POOL_IDLE_TIMEOUT_MS: config.get<string>('DATABASE_POOL_IDLE_TIMEOUT_MS'),
        }),
        // Bounded start-up retries for transient connection failures; see database/connect-retry.
        ...buildConnectRetryPolicy(
          readConnectRetryConfig({
            DATABASE_CONNECT_ATTEMPTS: config.get<string>('DATABASE_CONNECT_ATTEMPTS'),
            DATABASE_CONNECT_RETRY_DELAY_MS: config.get<string>('DATABASE_CONNECT_RETRY_DELAY_MS'),
          }),
        ),
      }),
      // Eager entity graphs are read in batches instead of one 57-71 JOIN statement; see
      // database/eager-graph. Initialisation (and its retries) stays with Nest, as before.
      dataSourceFactory: async (options) => enableGraphLoading(new DataSource(options!)),
    }),
    UserModule,
    AuthModule,
    CompanyModule,
    ClientModule,
    ClientPortalUserModule,
    ClientPortalModule,
    ContractPricingModule,
    GuardProfileModule,
    JobModule,
    JobApplicationModule,
    AssignmentModule,
    ShiftModule,
    TimesheetModule,
    JobSlotModule,
    JobMatchModule,
    CompanyGuardModule,
    MatchingModule,
    AttendanceModule,
    IncidentModule,
    SiteModule,
    SafetyAlertModule,
    DailyLogModule,
    AttachmentModule,
    AuditLogModule,
    NotificationModule,
    PayrollBatchModule,
    InvoiceBatchModule,
    ReportModule,
    SchedulerModule,
    PayRuleModule,
    ComplianceModule,
    ScreeningModule,
    AvailabilityModule,
    LeaveModule,
    CoverageModule,
    FinanceModule,
    GuardPersonnelModule,
    ClientWeeklyApprovalModule,
    CompanyMembershipModule,
    RotaSlotModule,
    ShiftAmendmentModule,
    WelfarePushModule,
    OperationsModule,
    PatrolModule,
    CompanyVerificationModule,
    DemonstrationModule,
    AccountDeletionAdminModule,
    GuardEmailCorrectionAdminModule,
    AdminOverviewModule,
    CompanyStaffModule,
  ],
  controllers: [HealthController],
  providers: [
    PoolDiagnosticsService,
    // SEC-PUBLIC-03: only an APPROVED company may perform operational actions (every mutating company route).
    { provide: APP_INTERCEPTOR, useClass: CompanyApprovalInterceptor },
    // SEC-PUBLIC-04: every response to a Guard is reduced to what a Guard may see (owner accounts, client contacts and
    // company money never leave the server for a Guard, whichever route or nested relation carries them).
    { provide: APP_INTERCEPTOR, useClass: GuardResponsePrivacyInterceptor },
  ],
})
export class AppModule {}
