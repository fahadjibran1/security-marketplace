import { Module } from '@nestjs/common';
import { AdminOverviewController } from './admin-overview.controller';
import { AdminOverviewService } from './admin-overview.service';
import { S4CasesController, S4CasesReadGuard, S4CaseHumanResolverController } from './s4-cases.controller';
import { S4CasesService } from './s4-cases.service';
import { S4OperationsController, S4OperationsReadGuard } from './s4-operations.controller';

@Module({
  controllers: [AdminOverviewController, S4OperationsController, S4CasesController, S4CaseHumanResolverController],
  providers: [AdminOverviewService, S4OperationsReadGuard, S4CasesReadGuard, S4CasesService],
})
export class AdminOverviewModule {}

