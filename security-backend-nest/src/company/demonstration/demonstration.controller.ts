import { Body, Controller, Get, Param, ParseIntPipe, Put, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, Min } from 'class-validator';
import { JwtPayload } from '../../auth/types/jwt-payload.type';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../../user/entities/user.entity';
import { DemonstrationService } from './demonstration.service';

export class DesignateDemonstrationDto {
  /** Every Guard of the demonstration company (all of its linked Guards must be listed). */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsInt({ each: true })
  @Min(1, { each: true })
  guardIds!: number[];
}

/**
 * S4 platform administration of the demonstration designation (Migration 78). Platform Admins only; designating also
 * needs a two-step verified session (checked in the service). There is deliberately no route that removes it.
 */
@Controller('admin/demonstration/companies')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class DemonstrationController {
  constructor(private readonly demonstration: DemonstrationService) {}

  @Get(':companyId')
  get(@CurrentUser() user: JwtPayload, @Param('companyId', ParseIntPipe) companyId: number) {
    return this.demonstration.get(user, companyId);
  }

  @Put(':companyId')
  designate(
    @CurrentUser() user: JwtPayload,
    @Param('companyId', ParseIntPipe) companyId: number,
    @Body() dto: DesignateDemonstrationDto,
  ) {
    return this.demonstration.designate(user, companyId, dto.guardIds);
  }
}
