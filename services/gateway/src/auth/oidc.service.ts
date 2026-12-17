import * as crypto from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export type OidcRole = 'dtp_engineer' | 'publikations_pruefer';

export interface VerifiedJwtClaims {
  iss: string;
  sub: string;
  aud: string;
  name: string;
  org: string;
  roles: string[];
  scope: string;
  amr: string[];
  iat: number;
  exp: number;
  jti: string;
}

export interface AuthorizeRequestInput {
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method: 'S256';
  role?: OidcRole;
  scope?: string;
}

export interface TokenExchangeInput {
  grant_type: 'authorization_code';
  code: string;
  code_verifier: string;
  client_id: string;
  redirect_uri: string;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function sha256Base64Url(input: string): string {
  return base64UrlEncode(crypto.createHash('sha256').update(input, 'utf8').digest());
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

@Injectable()
export class OidcService {
  private readonly issuer =
    process.env.OIDC_ISSUER ?? 'https://auth.regelsatz.studio/realms/dach-dtp';
  private readonly audience = 'regelsatz-nestjs-gateway';
  private readonly allowedClients = new Set(['regelsatz-web-angular', 'regelsatz-cli-qa']);
  private readonly allowedRedirects = new Set([
    'http://127.0.0.1:4200/callback',
    'http://localhost:4200/callback',
    'http://127.0.0.1:4210/callback',
  ]);
  private readonly keyId = 'regelsatz-rs256-2027-01';
  private readonly privateKey: crypto.KeyObject;
  private readonly publicKey: crypto.KeyObject;
  private readonly publicJwk: Record<string, unknown>;

  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {
    // Generate ephemeral RSA-2048 signing pair (or load PEM via env in production)
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });
    this.privateKey = privateKey;
    this.publicKey = publicKey;
    const exported = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
    this.publicJwk = {
      ...exported,
      kid: this.keyId,
      alg: 'RS256',
      use: 'sig',
    };
  }

  getDiscoveryDocument(baseUrl: string): Record<string, unknown> {
    return {
      issuer: this.issuer,
      authorization_endpoint: `${baseUrl}/oauth/authorize`,
      token_endpoint: `${baseUrl}/oauth/token`,
      userinfo_endpoint: `${baseUrl}/oauth/userinfo`,
      jwks_uri: `${baseUrl}/.well-known/jwks.json`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      code_challenge_methods_supported: ['S256'],
      id_token_signing_alg_values_supported: ['RS256'],
      scopes_supported: ['openid', 'profile', 'dtp:solve', 'dtp:edit', 'dtp:export'],
    };
  }

  getJwks(): { keys: Array<Record<string, unknown>> } {
    return { keys: [this.publicJwk] };
  }

  async issueAuthorizationCode(input: AuthorizeRequestInput): Promise<{
    code: string;
    expires_in: number;
    pkce_method: 'S256';
  }> {
    if (!this.allowedClients.has(input.client_id)) {
      throw new BadRequestException('Unbekannte OAuth-2.0 client_id.');
    }
    if (!this.allowedRedirects.has(input.redirect_uri)) {
      throw new BadRequestException('Ungültige redirect_uri für PKCE-Flow.');
    }
    if (input.code_challenge_method !== 'S256') {
      throw new BadRequestException('Nur PKCE code_challenge_method=S256 ist zulässig (RFC 7636).');
    }
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(input.code_challenge)) {
      throw new BadRequestException('Ungültiges Base64URL-Format für code_challenge.');
    }

    const role: OidcRole =
      input.role === 'publikations_pruefer' ? 'publikations_pruefer' : 'dtp_engineer';
    const scope =
      role === 'dtp_engineer'
        ? 'openid profile dtp:solve dtp:edit dtp:export'
        : 'openid profile dtp:solve dtp:export';

    const rawCode = `rs_ac_${base64UrlEncode(crypto.randomBytes(24))}`;
    const codeHash = sha256Hex(rawCode);
    const expiresInSec = 120;

    await this.db.query(
      `
      INSERT INTO oidc_auth_codes (
        code_hash, client_id, redirect_uri, code_challenge, code_challenge_method,
        subject, display_name, organization, role, scope, used, expires_at
      )
      VALUES ($1, $2, $3, $4, 'S256', $5, $6, $7, $8, $9, FALSE, NOW() + INTERVAL '120 seconds')
      `,
      [
        codeHash,
        input.client_id,
        input.redirect_uri,
        input.code_challenge,
        role === 'dtp_engineer' ? 'usr_divo_tarjono_01' : 'usr_pruefer_hochschule_02',
        role === 'dtp_engineer'
          ? 'Divo Tarjono (DTP-Backend)'
          : 'Qualitätsprüfung (BITV / ISO)',
        'Hochschul- & Behörden-Satzverbund',
        role,
        scope,
      ],
    );

    return { code: rawCode, expires_in: expiresInSec, pkce_method: 'S256' };
  }

  async exchangeCodeForTokens(input: TokenExchangeInput): Promise<{
    access_token: string;
    id_token: string;
    token_type: 'Bearer';
    expires_in: number;
    session: {
      authenticated: boolean;
      issuer: string;
      subject: string;
      displayName: string;
      organization: string;
      roles: string[];
      scope: string;
      pkceMethod: 'S256';
      codeVerifierPreview: string;
      codeChallengeS256: string;
      expiresAtIso: string;
      jwtPreview: string;
      accessToken: string;
    };
  }> {
    if (input.grant_type !== 'authorization_code') {
      throw new BadRequestException('Nur grant_type=authorization_code wird unterstützt.');
    }
    if (!input.code_verifier || input.code_verifier.length < 43 || input.code_verifier.length > 128) {
      throw new BadRequestException('code_verifier muss 43 bis 128 Zeichen umfassen (RFC 7636).');
    }

    const codeHash = sha256Hex(input.code);

    // Atomically consume the authorization code inside a short PG transaction (anti-replay!)
    const row = await this.db.withTransaction(async (client) => {
      const res = await client.query<{
        client_id: string;
        redirect_uri: string;
        code_challenge: string;
        subject: string;
        display_name: string;
        organization: string;
        role: OidcRole;
        scope: string;
        used: boolean;
        expired: boolean;
      }>(
        `
        SELECT client_id, redirect_uri, code_challenge, subject, display_name,
               organization, role, scope, used, (expires_at < NOW()) AS expired
        FROM oidc_auth_codes
        WHERE code_hash = $1
        FOR UPDATE
        `,
        [codeHash],
      );

      const record = res.rows[0];
      if (!record) {
        throw new BadRequestException('Authorization Code unbekannt oder ungültig.');
      }
      if (record.used) {
        throw new BadRequestException('Authorization Code wurde bereits verwendet (Replay abgelehnt).');
      }
      if (record.expired) {
        throw new BadRequestException('Authorization Code ist abgelaufen.');
      }
      if (record.client_id !== input.client_id || record.redirect_uri !== input.redirect_uri) {
        throw new BadRequestException('client_id oder redirect_uri stimmt nicht überein.');
      }

      const computedChallenge = sha256Base64Url(input.code_verifier);
      const a = Buffer.from(computedChallenge, 'utf8');
      const b = Buffer.from(record.code_challenge, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        throw new BadRequestException('PKCE S256 Verifizierung fehlgeschlagen (code_verifier ungültig).');
      }

      await client.query('UPDATE oidc_auth_codes SET used = TRUE WHERE code_hash = $1', [codeHash]);
      return record;
    });

    const nowSec = Math.floor(Date.now() / 1000);
    const expiresInSec = 3600;
    const claims: VerifiedJwtClaims = {
      iss: this.issuer,
      sub: row.subject,
      aud: this.audience,
      name: row.display_name,
      org: row.organization,
      roles: [row.role, 'idml_exporter'],
      scope: row.scope,
      amr: ['pwd', 'pkce_s256'],
      iat: nowSec,
      exp: nowSec + expiresInSec,
      jti: crypto.randomUUID(),
    };

    const accessToken = this.signRs256Jwt(claims);
    const expiresAtIso = new Date((nowSec + expiresInSec) * 1000).toISOString();

    await this.db.query(
      `
      INSERT INTO audit_events (event_type, actor_sub, actor_role, document_code, http_status, metadata_json)
      VALUES ('oidc_token_issued', $1, $2, NULL, 200, $3::jsonb)
      `,
      [row.subject, row.role, JSON.stringify({ pkceMethod: 'S256', clientId: row.client_id })],
    );

    return {
      access_token: accessToken,
      id_token: accessToken,
      token_type: 'Bearer',
      expires_in: expiresInSec,
      session: {
        authenticated: true,
        issuer: this.issuer,
        subject: row.subject,
        displayName: row.display_name,
        organization: row.organization,
        roles: claims.roles,
        scope: row.scope,
        pkceMethod: 'S256',
        codeVerifierPreview: `${input.code_verifier.slice(0, 26)}…`,
        codeChallengeS256: row.code_challenge,
        expiresAtIso,
        jwtPreview: JSON.stringify(claims, null, 2),
        accessToken,
      },
    };
  }

  verifyBearerToken(token: string): VerifiedJwtClaims {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('Ungültiges JWT-Format.');
    }
    const [headerB64, payloadB64, sigB64] = parts;
    const headerJson = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (headerJson.alg !== 'RS256' || headerJson.kid !== this.keyId) {
      throw new UnauthorizedException('JWT-Algorithmus oder Schlüssel-ID ungültig.');
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = Buffer.from(sigB64, 'base64url');
    if (!verifier.verify(this.publicKey, signature)) {
      throw new UnauthorizedException('JWT-Signaturprüfung (RS256) fehlgeschlagen.');
    }

    const claims = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as VerifiedJwtClaims;

    const nowSec = Math.floor(Date.now() / 1000);
    if (claims.iss !== this.issuer || claims.aud !== this.audience || claims.exp <= nowSec) {
      throw new UnauthorizedException('JWT abgelaufen oder ungültiger Aussteller.');
    }
    return claims;
  }

  private signRs256Jwt(claims: VerifiedJwtClaims): string {
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: this.keyId }));
    const payload = base64UrlEncode(JSON.stringify(claims));
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(`${header}.${payload}`);
    signer.end();
    const sig = base64UrlEncode(signer.sign(this.privateKey));
    return `${header}.${payload}.${sig}`;
  }
}
