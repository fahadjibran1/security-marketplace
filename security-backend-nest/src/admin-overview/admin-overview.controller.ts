import { Controller, Get, UseGuards } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { UserRole } from '../user/entities/user.entity';
import { AdminOverviewService } from './admin-overview.service';

/**
 * Platform Admin operational overview. Counts only. JwtAuthGuard enforces the Platform Admin
 * two-step session through JwtStrategy (an enrolled admin's token must carry the `mfa` claim);
 * RolesGuard then restricts the route to UserRole.ADMIN.
 */
@Controller('admin/overview')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminOverviewController {
  constructor(private readonly overview: AdminOverviewService) {}

  @Get()
  getOverview() {
    return this.overview.getOverview();
  }
}
