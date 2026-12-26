import { Module } from '@nestjs/common';
import { AuthModule } from './auth.module';
import { GuardEmailCorrectionAdminController } from './guard-email-correction-admin.controller';

@Module({
  imports: [AuthModule],
  controllers: [GuardEmailCorrectionAdminController],
})
export class GuardEmailCorrectionAdminModule {}
