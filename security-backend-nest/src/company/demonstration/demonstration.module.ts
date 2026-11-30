import { Module } from '@nestjs/common';
import { AuditLogModule } from '../../audit-log/audit-log.module';
import { DemonstrationController } from './demonstration.controller';
import { DemonstrationService } from './demonstration.service';

/** Demonstration designation administration (Migration 78). A module of its own, like CompanyVerificationModule. */
@Module({
  imports: [AuditLogModule],
  controllers: [DemonstrationController],
  providers: [DemonstrationService],
})
export class DemonstrationModule {}
