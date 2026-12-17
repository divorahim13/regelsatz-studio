import * as fs from 'node:fs';
import * as path from 'node:path';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { INITIAL_SCENARIOS } from './seed-data';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;

  constructor() {
    const connectionString =
      process.env.DATABASE_URL ??
      'postgresql://regelsatz@127.0.0.1:55436/regelsatz_studio';

    this.pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.ensureSchemaAndSeeds();
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async ping(): Promise<boolean> {
    const res = await this.pool.query<{ ok: number }>('SELECT 1 AS ok');
    return res.rows[0]?.ok === 1;
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL statement_timeout = '8s'");
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  private async ensureSchemaAndSeeds(): Promise<void> {
    const candidates = [
      path.resolve(process.cwd(), '../../db/migrations/001_init.sql'),
      path.resolve(process.cwd(), 'db/migrations/001_init.sql'),
      path.resolve(__dirname, '../../../../db/migrations/001_init.sql'),
    ];
    const migrationPath = candidates.find((p) => fs.existsSync(p));
    if (migrationPath) {
      const ddl = fs.readFileSync(migrationPath, 'utf8');
      await this.pool.query(ddl);
    } else {
      this.logger.warn('Migration SQL file not found on disk; assuming schema already applied.');
    }

    for (const sc of INITIAL_SCENARIOS) {
      await this.pool.query(
        `
        INSERT INTO documents (code, scenario_id, title, sector, subtitle, rules_json, blocks_json, version, updated_by)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, 1, 'system_seed')
        ON CONFLICT (code) DO UPDATE
        SET blocks_json = EXCLUDED.blocks_json,
            rules_json = EXCLUDED.rules_json,
            title = EXCLUDED.title,
            subtitle = EXCLUDED.subtitle
        WHERE documents.updated_by = 'system_seed'
        `,
        [
          sc.code,
          sc.id,
          sc.title,
          sc.sector,
          sc.subtitle,
          JSON.stringify(sc.rules),
          JSON.stringify(sc.blocks),
        ],
      );
    }

    // Purge expired one-time auth codes on startup
    await this.pool.query('DELETE FROM oidc_auth_codes WHERE expires_at < NOW()');
    this.logger.log('PostgreSQL 16 schema verified and institutional scenarios seeded.');
  }
}
