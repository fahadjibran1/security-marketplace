import { CanActivate, Controller, ExecutionContext, Get, Header, Injectable, Logger, NotFoundException, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { AdminOverviewService } from './admin-overview.service';
import { OperationsReadGate, operationsAuthorized } from './s4-operations-policy';

@Injectable()
export class S4OperationsReadGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ method: string; headers: Record<string, unknown>; originalUrl?: string }>();
    // The fixed route accepts no query parameters, body arguments or overrides.
    if (request.originalUrl?.includes('?') || !operationsAuthorized(request.method, request.headers.authorization, process.env)) {
      throw new NotFoundException();
    }
    return true;
  }
}

@ApiExcludeController()
@Controller('internal/s4-operations')
@UseGuards(S4OperationsReadGuard)
export class S4OperationsController {
  private readonly gate = new OperationsReadGate();
  private readonly logger = new Logger(S4OperationsController.name);
  constructor(private readonly overview: AdminOverviewService) {}

  @Get('overview')
  @Header('Cache-Control', 'no-store, private')
  async getOverview() {
    try {
      const result = await this.gate.read(() => this.overview.getOverview());
      this.logger.log('s4_operations_overview_read');
      return result;
    } catch {
      // Never propagate source errors or database details to Palwasha.
      this.logger.warn('s4_operations_overview_unavailable');
      throw new ServiceUnavailableException('Operations counts temporarily unavailable');
    }
  }
}
