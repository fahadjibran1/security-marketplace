import { Module } from '@nestjs/common';
import { AdminOverviewController } from './admin-overview.controller';
import { AdminOverviewService } from './admin-overview.service';
import { S4OperationsController, S4OperationsReadGuard } from './s4-operations.controller';

@Module({
  controllers: [AdminOverviewController, S4OperationsController],
  providers: [AdminOverviewService, S4OperationsReadGuard],
})
export class AdminOverviewModule {}
