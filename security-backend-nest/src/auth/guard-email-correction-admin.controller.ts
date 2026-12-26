import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { UserRole } from '../user/entities/user.entity';
import { InitiateGuardEmailCorrectionDto, LookupGuardEmailCorrectionDto } from './dto/guard-email-correction.dto';
import { GuardEmailCorrectionService } from './guard-email-correction.service';
import { JwtPayload } from './types/jwt-payload.type';

/**
 * Platform Admin Guard email correction (S4-001). JwtAuthGuard enforces a live admin session (including
 * two-step verification once the admin is enrolled). The service additionally requires the `mfa` claim,
 * so an unenrolled password-only admin cannot start a correction.
 */
@Controller('admin/guard-email-corrections')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class GuardEmailCorrectionAdminController {
  constructor(private readonly corrections: GuardEmailCorrectionService) {}

  @Get()
  list(@CurrentUser() admin: JwtPayload) {
    return this.corrections.list(admin);
  }

  @Get('lookup')
  lookup(@CurrentUser() admin: JwtPayload, @Query() query: LookupGuardEmailCorrectionDto) {
    return this.corrections.lookup(admin, query.q);
  }

  @Post()
  @HttpCode(200)
  initiate(@CurrentUser() admin: JwtPayload, @Body() dto: InitiateGuardEmailCorrectionDto) {
    return this.corrections.initiate(admin, dto);
  }
}
