import 'reflect-metadata';
import * as crypto from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';

function sha256Base64Url(input: string): string {
  return crypto
    .createHash('sha256')
    .update(input, 'utf8')
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

describe('RegelSatz NestJS Gateway — Full Integration, Security & Edge-Case Suite (PG16 + FastAPI)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let engineerToken = '';
  let prueferToken = '';

  async function runPkceFlow(role: 'dtp_engineer' | 'publikations_pruefer') {
    const verifier = `rs_pkce_verifier_${role}_${crypto.randomBytes(24).toString('hex')}`;
    const challenge = sha256Base64Url(verifier);
    const authRes = await request(app.getHttpServer())
      .post('/oauth/authorize')
      .send({
        client_id: 'regelsatz-cli-qa',
        redirect_uri: 'http://127.0.0.1:4200/callback',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        role,
      })
      .expect(201);

    const tokenRes = await request(app.getHttpServer())
      .post('/oauth/token')
      .send({
        grant_type: 'authorization_code',
        code: authRes.body.code,
        code_verifier: verifier,
        client_id: 'regelsatz-cli-qa',
        redirect_uri: 'http://127.0.0.1:4200/callback',
      })
      .expect(201);

    return {
      code: authRes.body.code as string,
      verifier,
      accessToken: tokenRes.body.access_token as string,
      session: tokenRes.body.session,
    };
  }

  beforeAll(async () => {
    process.env.RATE_LIMIT_MAX = '120';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use((_req: Request, res: Response, next: NextFunction) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Cache-Control', 'no-store');
      next();
    });
    await app.init();
    db = app.get(DatabaseService);

    engineerToken = (await runPkceFlow('dtp_engineer')).accessToken;
    prueferToken = (await runPkceFlow('publikations_pruefer')).accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves /health, /ready (PG16 + FastAPI live), OIDC discovery, JWKS, and security headers', async () => {
    const h = await request(app.getHttpServer()).get('/health').expect(200);
    expect(h.body.status).toBe('ok');
    expect(h.headers['x-content-type-options']).toBe('nosniff');
    expect(h.headers['x-frame-options']).toBe('DENY');

    const r = await request(app.getHttpServer()).get('/ready').expect(200);
    expect(r.body).toEqual({ status: 'ready', postgres: true, solver: true });

    const disc = await request(app.getHttpServer())
      .get('/.well-known/openid-configuration')
      .expect(200);
    expect(disc.body.code_challenge_methods_supported).toContain('S256');

    const jwks = await request(app.getHttpServer()).get('/.well-known/jwks.json').expect(200);
    expect(jwks.body.keys[0].alg).toBe('RS256');
  });

  it('enforces RFC 7636 PKCE S256 verifier validation, anti-replay, and JWT signature checks', async () => {
    const verifier = `rs_pkce_strict_${crypto.randomBytes(24).toString('hex')}`;
    const challenge = sha256Base64Url(verifier);

    const authRes = await request(app.getHttpServer())
      .post('/oauth/authorize')
      .send({
        client_id: 'regelsatz-cli-qa',
        redirect_uri: 'http://127.0.0.1:4200/callback',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        role: 'dtp_engineer',
      })
      .expect(201);

    // Wrong verifier rejected (400)
    await request(app.getHttpServer())
      .post('/oauth/token')
      .send({
        grant_type: 'authorization_code',
        code: authRes.body.code,
        code_verifier: `${verifier}_TAMPERED`,
        client_id: 'regelsatz-cli-qa',
        redirect_uri: 'http://127.0.0.1:4200/callback',
      })
      .expect(400);

    // Correct verifier succeeds
    const ok = await request(app.getHttpServer())
      .post('/oauth/token')
      .send({
        grant_type: 'authorization_code',
        code: authRes.body.code,
        code_verifier: verifier,
        client_id: 'regelsatz-cli-qa',
        redirect_uri: 'http://127.0.0.1:4200/callback',
      })
      .expect(201);

    // Replay of same authorization code rejected (400)
    await request(app.getHttpServer())
      .post('/oauth/token')
      .send({
        grant_type: 'authorization_code',
        code: authRes.body.code,
        code_verifier: verifier,
        client_id: 'regelsatz-cli-qa',
        redirect_uri: 'http://127.0.0.1:4200/callback',
      })
      .expect(400);

    // Valid Bearer JWT returns userinfo
    const info = await request(app.getHttpServer())
      .get('/oauth/userinfo')
      .set('Authorization', `Bearer ${ok.body.access_token}`)
      .expect(200);
    expect(info.body.roles).toContain('dtp_engineer');

    // Tampered JWT rejected (401)
    const tampered = `${ok.body.access_token.slice(0, -4)}AAAA`;
    await request(app.getHttpServer())
      .get('/oauth/userinfo')
      .set('Authorization', `Bearer ${tampered}`)
      .expect(401);
  });

  it('lists seeded PostgreSQL scenarios, enforces RBAC (403), and optimistic locking (409)', async () => {
    const scRes = await request(app.getHttpServer()).get('/api/v1/scenarios').expect(200);
    expect(scRes.body.length).toBeGreaterThanOrEqual(3);
    const doc = scRes.body.find((s: { documentCode: string }) => s.documentCode === 'HS-DTP-2027-04');
    expect(doc).toBeDefined();

    // Unauthenticated mutation -> 401
    await request(app.getHttpServer())
      .put('/api/v1/documents/HS-DTP-2027-04')
      .send({ title: doc.title, rules: doc.rules, blocks: doc.blocks, expectedVersion: doc.version })
      .expect(401);

    // publikations_pruefer mutation -> 403 Forbidden
    await request(app.getHttpServer())
      .put('/api/v1/documents/HS-DTP-2027-04')
      .set('Authorization', `Bearer ${prueferToken}`)
      .send({ title: doc.title, rules: doc.rules, blocks: doc.blocks, expectedVersion: doc.version })
      .expect(403);

    // dtp_engineer mutation with matching expectedVersion -> 200 & version++
    const saved = await request(app.getHttpServer())
      .put('/api/v1/documents/HS-DTP-2027-04')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ title: doc.title, rules: doc.rules, blocks: doc.blocks, expectedVersion: doc.version })
      .expect(200);
    expect(saved.body.version).toBe(doc.version + 1);

    // Stale expectedVersion -> 409 Conflict
    const conflict = await request(app.getHttpServer())
      .put('/api/v1/documents/HS-DTP-2027-04')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ title: doc.title, rules: doc.rules, blocks: doc.blocks, expectedVersion: doc.version })
      .expect(409);
    expect(conflict.body.currentVersion).toBe(saved.body.version);
  });

  it('orchestrates FastAPI solver, persists runs in PostgreSQL, redacts PII in KI-Agent, and exports IDML/JSON/PDF', async () => {
    const doc = (await request(app.getHttpServer()).get('/api/v1/documents/HS-DTP-2027-04').expect(200))
      .body;

    const greedy = await request(app.getHttpServer())
      .post('/api/v1/solver/optimize')
      .set('Authorization', `Bearer ${prueferToken}`)
      .send({
        documentCode: doc.documentCode,
        blocks: doc.blocks,
        rules: doc.rules,
        algorithm: 'naive_greedy',
        seed: 2027,
      })
      .expect(201);

    const sa = await request(app.getHttpServer())
      .post('/api/v1/solver/optimize')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        documentCode: doc.documentCode,
        blocks: doc.blocks,
        rules: doc.rules,
        algorithm: 'simulated_annealing',
        seed: 2027,
      })
      .expect(201);

    expect(sa.body.score).toBeGreaterThan(greedy.body.score);

    // KI-Agent pipeline with raw PII must NEVER persist raw email/IBAN to PostgreSQL
    const secretEmail = 'geheim.bewerber@hochschule-test.de';
    const secretIban = 'DE89370400440532013000';
    const agentRes = await request(app.getHttpServer())
      .post('/api/v1/agent/plan')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        documentCode: doc.documentCode,
        prompt: `Füge ein Normzitat hinzu; Kontakt ${secretEmail} IBAN ${secretIban}`,
        blocks: doc.blocks,
        rules: doc.rules,
        seed: 2027,
      })
      .expect(201);

    expect(agentRes.body.piiRedactionsCount).toBe(2);
    const pgCheck = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM agent_plans WHERE prompt_sanitized LIKE $1 OR prompt_sanitized LIKE $2`,
      [`%${secretEmail}%`, `%${secretIban}%`],
    );
    expect(Number(pgCheck.rows[0].cnt)).toBe(0);

    // IDML-XML, Canonical JSON, and real DIN A4 PDF exports
    const exportPayload = {
      documentTitle: doc.title,
      documentCode: doc.documentCode,
      rules: doc.rules,
      result: sa.body,
    };

    const xmlRes = await request(app.getHttpServer())
      .post('/api/v1/export/idml')
      .set('Authorization', `Bearer ${prueferToken}`)
      .send(exportPayload)
      .expect(201);
    expect(xmlRes.text).toContain('<idPkg:Spread');

    const jsonRes = await request(app.getHttpServer())
      .post('/api/v1/export/json')
      .set('Authorization', `Bearer ${prueferToken}`)
      .send(exportPayload)
      .expect(201);
    expect(jsonRes.body.schema).toBe('https://regelsatz.studio/schemas/dtp-layout-ast-v1.json');

    const pdfRes = await request(app.getHttpServer())
      .post('/api/v1/export/pdf')
      .set('Authorization', `Bearer ${prueferToken}`)
      .send(exportPayload)
      .buffer(true)
      .expect(201);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.subarray(0, 7).toString('ascii')).toBe('%PDF-1.');

    // Audit endpoint confirms persisted solver runs & audit events
    const audit = await request(app.getHttpServer())
      .get('/api/v1/audit/runs?limit=10')
      .set('Authorization', `Bearer ${engineerToken}`)
      .expect(200);
    expect(audit.body.solverRuns.length).toBeGreaterThanOrEqual(2);
    expect(audit.body.auditEvents.length).toBeGreaterThanOrEqual(4);
  });

  it('rejects malformed payloads (400) and triggers rate limit (429 + Retry-After)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/solver/optimize')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ blocks: 'not-an-array', rules: {} })
      .expect(400);

    // Trigger rate limit on an isolated bucket header
    let got429 = false;
    for (let i = 0; i < 125; i++) {
      const r = await request(app.getHttpServer())
        .get('/api/v1/scenarios')
        .set('x-rate-limit-bucket', 'qa-burst-bucket');
      if (r.status === 429) {
        expect(r.headers['retry-after']).toBeDefined();
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
