import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  AuthenticatedRequest,
  BearerAuthGuard,
  RequireRole,
} from '../auth/bearer-auth.guard';
import { DatabaseService } from '../database/database.service';
import {
  agentPlanDtoSchema,
  exportDtoSchema,
  solverOptimizeDtoSchema,
  updateDocumentDtoSchema,
} from './dto.schemas';
import { SolverClientService } from './solver-client.service';
import { StudioService } from './studio.service';

@Controller()
export class StudioController {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(SolverClientService) private readonly solverClient: SolverClientService,
    @Inject(StudioService) private readonly studio: StudioService,
  ) {}

  @Get('health')
  health() {
    return { status: 'ok', service: 'regelsatz-gateway', version: '1.0.0' };
  }

  @Get('ready')
  async ready() {
    const [pgOk, solverOk] = await Promise.all([
      this.db.ping().catch(() => false),
      this.solverClient.checkHealth(),
    ]);
    if (!pgOk || !solverOk) {
      throw new ServiceUnavailableException({
        status: 'degraded',
        postgres: pgOk,
        solver: solverOk,
      });
    }
    return { status: 'ready', postgres: true, solver: true };
  }

  @Get('api/v1/scenarios')
  listScenarios() {
    return this.studio.listScenarios();
  }

  @Get('api/v1/documents/:code')
  getDocument(@Param('code') code: string) {
    return this.studio.getDocumentByCode(code);
  }

  @Put('api/v1/documents/:code')
  @UseGuards(BearerAuthGuard)
  @RequireRole('dtp_engineer')
  async updateDocument(
    @Param('code') code: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = updateDocumentDtoSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Ungültige Dokument-Speicheranfrage.',
        issues: parsed.error.issues,
      });
    }
    return this.studio.updateDocumentWithOptimisticLock(code, parsed.data, req.oidcUser!);
  }

  @Post('api/v1/solver/optimize')
  @UseGuards(BearerAuthGuard)
  async optimize(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = solverOptimizeDtoSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Ungültige Solver-Parameter.',
        issues: parsed.error.issues,
      });
    }
    return this.studio.runAndPersistSolver(parsed.data, req.oidcUser!);
  }

  @Post('api/v1/agent/plan')
  @UseGuards(BearerAuthGuard)
  async planAgent(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = agentPlanDtoSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Ungültige KI-Auftragsanfrage.',
        issues: parsed.error.issues,
      });
    }
    return this.studio.runAndPersistAgentPlan(parsed.data, req.oidcUser!);
  }

  @Post('api/v1/export/idml')
  @UseGuards(BearerAuthGuard)
  async exportIdml(
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const parsed = exportDtoSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ message: 'Ungültige IDML-Exportanfrage.', issues: parsed.error.issues });
    }
    const xml = (await this.studio.exportArtifact('idml', parsed.data, req.oidcUser!)) as string;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  }

  @Post('api/v1/export/json')
  @UseGuards(BearerAuthGuard)
  async exportJson(
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const parsed = exportDtoSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ message: 'Ungültige JSON-Exportanfrage.', issues: parsed.error.issues });
    }
    const json = (await this.studio.exportArtifact('json', parsed.data, req.oidcUser!)) as string;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(json);
  }

  @Post('api/v1/export/pdf')
  @UseGuards(BearerAuthGuard)
  async exportPdf(
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const parsed = exportDtoSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ message: 'Ungültige PDF-Exportanfrage.', issues: parsed.error.issues });
    }
    const pdf = (await this.studio.exportArtifact('pdf', parsed.data, req.oidcUser!)) as Buffer;
    const safeName = parsed.data.documentCode.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.pdf"`);
    res.send(pdf);
  }

  @Get('api/v1/audit/runs')
  @UseGuards(BearerAuthGuard)
  listAuditRuns(@Query('limit') limit?: string) {
    const parsed = limit ? Number(limit) : 20;
    return this.studio.listRecentRuns(Number.isFinite(parsed) ? parsed : 20);
  }
}
