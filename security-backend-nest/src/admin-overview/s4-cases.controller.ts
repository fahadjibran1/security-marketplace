import { CanActivate, Controller, ExecutionContext, Get, Header, Injectable, Logger, NotFoundException, Param, Req, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../user/entities/user.entity';
import { S4CasesService } from './s4-cases.service';
import { CASE_REF, CaseReadGate, caseConfig, casesAuthorized, humanCaseResolverAuthorized, projectCases, resolveCurrentCase } from './s4-cases-policy';

@Injectable()
export class S4CasesReadGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{ method: string; headers: Record<string, unknown>; originalUrl?: string }>();
    if (!casesAuthorized(req.method, req.headers.authorization, req.originalUrl, process.env) ||
        req.headers['transfer-encoding'] !== undefined ||
        (req.headers['content-length'] !== undefined && req.headers['content-length'] !== '0')) throw new NotFoundException();
    return true;
  }
}

@ApiExcludeController()
@Controller('internal/s4-cases')
@UseGuards(S4CasesReadGuard)
export class S4CasesController {
  private readonly gate = new CaseReadGate();
  private readonly logger = new Logger(S4CasesController.name);
  constructor(private readonly cases: S4CasesService) {}
  @Get('queue')
  @Header('Cache-Control', 'no-store, private')
  async getQueue() {
    try {
      const cfg = caseConfig(process.env);
      if (!cfg) throw new Error();
      const result = await this.gate.read(async () => projectCases(await this.cases.getCurrent(), cfg.key));
      this.logger.log('s4_cases_queue_read');
      return result;
    } catch {
      this.logger.warn('s4_cases_queue_unavailable');
      throw new ServiceUnavailableException('Case queue temporarily unavailable');
    }
  }
}

// This route is not part of the agent adapter. An authenticated MFA human Admin can
// resolve a CURRENT reference to an internal portal ID, not to the raw record.
@ApiExcludeController()
@Controller('admin/operations-case-reference')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class S4CaseHumanResolverController {
  private readonly gate = new CaseReadGate();
  private readonly logger = new Logger(S4CaseHumanResolverController.name);
  constructor(private readonly cases: S4CasesService) {}
  @Get(':ref')
  @Header('Cache-Control', 'no-store, private')
  async resolve(@Param('ref') ref: string, @Req() req: { user?: unknown; method: string; originalUrl?: string }) {
    if (!humanCaseResolverAuthorized(req.user) || req.method !== 'GET' || !req.originalUrl || req.originalUrl.includes('?') ||
        !CASE_REF.test(ref)) throw new NotFoundException();
    const cfg = caseConfig(process.env);
    if (!cfg) throw new NotFoundException();
    let found;
    try { found = await this.gate.read(async () => resolveCurrentCase(await this.cases.getCurrent(), ref, cfg.key)); }
    catch { throw new ServiceUnavailableException('Case reference temporarily unavailable'); }
    if (!found) throw new NotFoundException();
    this.logger.log('s4_current_case_reference_resolved');
    return found;
  }
}
