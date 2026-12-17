import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { VerifiedJwtClaims } from '../auth/oidc.service';
import { DatabaseService } from '../database/database.service';
import { SolverClientService } from './solver-client.service';

export interface DocumentRow {
  id: string;
  code: string;
  scenario_id: string;
  title: string;
  sector: 'Hochschule' | 'Behörde' | 'Verband';
  subtitle: string;
  rules_json: Record<string, unknown>;
  blocks_json: Array<Record<string, unknown>>;
  version: number;
  updated_by: string;
  updated_at: string;
}

@Injectable()
export class StudioService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(SolverClientService) private readonly solverClient: SolverClientService,
  ) {}

  async listScenarios() {
    const res = await this.db.query<DocumentRow>(
      `
      SELECT id, code, scenario_id, title, sector, subtitle, rules_json, blocks_json, version, updated_by, updated_at
      FROM documents
      ORDER BY id ASC
      `,
    );
    return res.rows.map((r) => ({
      id: r.scenario_id,
      title: r.title,
      sector: r.sector,
      subtitle: r.subtitle,
      documentCode: r.code,
      version: r.version,
      updatedBy: r.updated_by,
      updatedAt: r.updated_at,
      rules: r.rules_json,
      blocks: r.blocks_json,
    }));
  }

  async getDocumentByCode(code: string) {
    const res = await this.db.query<DocumentRow>(
      `
      SELECT id, code, scenario_id, title, sector, subtitle, rules_json, blocks_json, version, updated_by, updated_at
      FROM documents
      WHERE code = $1
      `,
      [code],
    );
    const row = res.rows[0];
    if (!row) {
      throw new NotFoundException(`Dokument '${code}' nicht gefunden.`);
    }
    return {
      id: row.scenario_id,
      documentCode: row.code,
      title: row.title,
      sector: row.sector,
      subtitle: row.subtitle,
      version: row.version,
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
      rules: row.rules_json,
      blocks: row.blocks_json,
    };
  }

  async updateDocumentWithOptimisticLock(
    code: string,
    payload: {
      title: string;
      rules: Record<string, unknown>;
      blocks: Array<Record<string, unknown>>;
      expectedVersion: number;
    },
    actor: VerifiedJwtClaims,
  ) {
    return this.db.withTransaction(async (client) => {
      const existing = await client.query<{ id: string; version: number }>(
        'SELECT id, version FROM documents WHERE code = $1 FOR UPDATE',
        [code],
      );
      const current = existing.rows[0];
      if (!current) {
        throw new NotFoundException(`Dokument '${code}' nicht gefunden.`);
      }
      if (current.version !== payload.expectedVersion) {
        throw new ConflictException({
          message: `Versionskonflikt (409): Dokument '${code}' wurde zwischenzeitlich aktualisiert.`,
          currentVersion: current.version,
          expectedVersion: payload.expectedVersion,
        });
      }

      const updated = await client.query<DocumentRow>(
        `
        UPDATE documents
        SET title = $1,
            rules_json = $2::jsonb,
            blocks_json = $3::jsonb,
            version = version + 1,
            updated_by = $4,
            updated_at = NOW()
        WHERE code = $5 AND version = $6
        RETURNING id, code, scenario_id, title, sector, subtitle, rules_json, blocks_json, version, updated_by, updated_at
        `,
        [
          payload.title,
          JSON.stringify(payload.rules),
          JSON.stringify(payload.blocks),
          actor.sub,
          code,
          payload.expectedVersion,
        ],
      );

      await client.query(
        `
        INSERT INTO audit_events (event_type, actor_sub, actor_role, document_code, http_status, metadata_json)
        VALUES ('document_saved', $1, $2, $3, 200, $4::jsonb)
        `,
        [
          actor.sub,
          actor.roles[0] ?? 'dtp_engineer',
          code,
          JSON.stringify({ newVersion: updated.rows[0].version, blockCount: payload.blocks.length }),
        ],
      );

      const row = updated.rows[0];
      return {
        id: row.scenario_id,
        documentCode: row.code,
        title: row.title,
        sector: row.sector,
        subtitle: row.subtitle,
        version: row.version,
        updatedBy: row.updated_by,
        updatedAt: row.updated_at,
        rules: row.rules_json,
        blocks: row.blocks_json,
      };
    });
  }

  async runAndPersistSolver(
    payload: {
      documentCode?: string;
      blocks: Array<Record<string, unknown>>;
      rules: Record<string, unknown>;
      algorithm: string;
      seed: number;
    },
    actor: VerifiedJwtClaims,
  ): Promise<Record<string, unknown>> {
    // 1. Call FastAPI Solver OUTSIDE any database transaction (no lock contention!)
    const result = await this.solverClient.optimize<Record<string, unknown>>({
      blocks: payload.blocks,
      rules: payload.rules,
      algorithm: payload.algorithm,
      seed: payload.seed,
    });

    // 2. Persist solver run & audit trail inside a short millisecond transaction
    const docCode = payload.documentCode ?? 'HS-DTP-2027-04';
    await this.db.withTransaction(async (client) => {
      const docRes = await client.query<{ id: string }>(
        'SELECT id FROM documents WHERE code = $1',
        [docCode],
      );
      const docId = docRes.rows[0]?.id ?? null;

      await client.query(
        `
        INSERT INTO solver_runs (
          document_id, document_code, algorithm, seed, iterations, duration_ms,
          score, baseline_greedy_score, delta_vs_greedy, hard_violations,
          soft_violations, layout_checksum, result_json, actor_sub
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14)
        `,
        [
          docId,
          docCode,
          result.algorithm,
          result.seed,
          result.iterations,
          result.durationMs,
          result.score,
          result.baselineGreedyScore,
          result.deltaVsGreedy,
          result.hardViolationCount,
          result.softViolationCount,
          result.layoutChecksum,
          JSON.stringify(result),
          actor.sub,
        ],
      );

      await client.query(
        `
        INSERT INTO audit_events (event_type, actor_sub, actor_role, document_code, http_status, metadata_json)
        VALUES ('solver_run', $1, $2, $3, 200, $4::jsonb)
        `,
        [
          actor.sub,
          actor.roles[0] ?? 'dtp_engineer',
          docCode,
          JSON.stringify({
            algorithm: result.algorithm,
            score: result.score,
            deltaVsGreedy: result.deltaVsGreedy,
            checksum: result.layoutChecksum,
          }),
        ],
      );
    });

    return result;
  }

  async runAndPersistAgentPlan(
    payload: {
      documentCode?: string;
      prompt: string;
      blocks: Array<Record<string, unknown>>;
      rules: Record<string, unknown>;
      seed: number;
    },
    actor: VerifiedJwtClaims,
  ): Promise<Record<string, unknown>> {
    // 1. Execute 3-stage KI-Agenten-Pipeline on FastAPI (includes PII-Guard redaction)
    const response = await this.solverClient.planAgent<{
      blocks: Array<Record<string, unknown>>;
      rules: Record<string, unknown>;
      plan: {
        prompt: string;
        addedBlocksCount: number;
        updatedRuleSummary: string;
        steps: Array<Record<string, unknown>>;
      };
      piiRedactionsCount: number;
      sanitizedPrompt: string;
      verifiedSolverResult: Record<string, unknown>;
    }>({
      prompt: payload.prompt,
      blocks: payload.blocks,
      rules: payload.rules,
      seed: payload.seed,
    });

    // 2. Store ONLY the PII-sanitized prompt & structured trace in PostgreSQL
    const docCode = payload.documentCode ?? 'HS-DTP-2027-04';
    await this.db.withTransaction(async (client) => {
      const docRes = await client.query<{ id: string }>(
        'SELECT id FROM documents WHERE code = $1',
        [docCode],
      );
      const docId = docRes.rows[0]?.id ?? null;

      await client.query(
        `
        INSERT INTO agent_plans (
          document_id, document_code, prompt_sanitized, pii_redactions_count,
          added_blocks_count, updated_rule_summary, steps_json, actor_sub
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
        `,
        [
          docId,
          docCode,
          response.sanitizedPrompt,
          response.piiRedactionsCount,
          response.plan.addedBlocksCount,
          response.plan.updatedRuleSummary,
          JSON.stringify(response.plan.steps),
          actor.sub,
        ],
      );

      await client.query(
        `
        INSERT INTO audit_events (event_type, actor_sub, actor_role, document_code, http_status, metadata_json)
        VALUES ('agent_plan', $1, $2, $3, 200, $4::jsonb)
        `,
        [
          actor.sub,
          actor.roles[0] ?? 'dtp_engineer',
          docCode,
          JSON.stringify({
            addedBlocksCount: response.plan.addedBlocksCount,
            piiRedactionsCount: response.piiRedactionsCount,
          }),
        ],
      );
    });

    return response;
  }

  async exportArtifact(
    format: 'idml' | 'json' | 'pdf',
    payload: {
      documentTitle: string;
      documentCode: string;
      rules: Record<string, unknown>;
      result: Record<string, unknown>;
    },
    actor: VerifiedJwtClaims,
  ): Promise<string | Buffer> {
    const out =
      format === 'pdf'
        ? await this.solverClient.exportPdf(payload)
        : await this.solverClient.exportText(
            format === 'idml' ? '/api/v1/export/idml' : '/api/v1/export/json',
            payload,
          );

    await this.db.query(
      `
      INSERT INTO audit_events (event_type, actor_sub, actor_role, document_code, http_status, metadata_json)
      VALUES ($1, $2, $3, $4, 200, $5::jsonb)
      `,
      [
        `export_${format}`,
        actor.sub,
        actor.roles[0] ?? 'dtp_engineer',
        payload.documentCode,
        JSON.stringify({ format, bytes: Buffer.byteLength(out) }),
      ],
    );

    return out;
  }

  async listRecentRuns(limit = 20) {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const runs = await this.db.query(
      `
      SELECT id, document_code, algorithm, seed, iterations, duration_ms, score,
             baseline_greedy_score, delta_vs_greedy, hard_violations, soft_violations,
             layout_checksum, actor_sub, created_at
      FROM solver_runs
      ORDER BY created_at DESC
      LIMIT $1
      `,
      [safeLimit],
    );
    const events = await this.db.query(
      `
      SELECT id, event_type, actor_sub, actor_role, document_code, http_status, metadata_json, created_at
      FROM audit_events
      ORDER BY created_at DESC
      LIMIT $1
      `,
      [safeLimit],
    );
    return {
      solverRuns: runs.rows,
      auditEvents: events.rows,
    };
  }
}
