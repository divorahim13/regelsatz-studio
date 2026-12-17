import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { OidcService } from './oidc.service';

const authorizeSchema = z.object({
  client_id: z.string().min(1).max(120),
  redirect_uri: z.string().url().max(240),
  code_challenge: z.string().min(43).max(128),
  code_challenge_method: z.literal('S256'),
  role: z.enum(['dtp_engineer', 'publikations_pruefer']).optional(),
  scope: z.string().max(240).optional(),
});

const tokenSchema = z.object({
  grant_type: z.literal('authorization_code'),
  code: z.string().min(8).max(200),
  code_verifier: z.string().min(43).max(128),
  client_id: z.string().min(1).max(120),
  redirect_uri: z.string().url().max(240),
});

@Controller()
export class OidcController {
  constructor(@Inject(OidcService) private readonly oidc: OidcService) {}

  @Get('.well-known/openid-configuration')
  discovery(@Req() req: Request): Record<string, unknown> {
    const host = req.get('host') ?? '127.0.0.1:4100';
    return this.oidc.getDiscoveryDocument(`${req.protocol}://${host}`);
  }

  @Get('.well-known/jwks.json')
  jwks(): { keys: Array<Record<string, unknown>> } {
    return this.oidc.getJwks();
  }

  @Post('oauth/authorize')
  async authorize(@Body() body: unknown) {
    const parsed = authorizeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Ungültige OAuth-2.0-PKCE-Anfrage.',
        issues: parsed.error.issues,
      });
    }
    return this.oidc.issueAuthorizationCode(parsed.data);
  }

  @Post('oauth/token')
  async token(@Body() body: unknown) {
    const parsed = tokenSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Ungültige Token-Exchange-Anfrage.',
        issues: parsed.error.issues,
      });
    }
    return this.oidc.exchangeCodeForTokens(parsed.data);
  }

  @Get('oauth/userinfo')
  userinfo(@Headers('authorization') authHeader?: string) {
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Bearer-Token fehlt.');
    }
    return this.oidc.verifyBearerToken(authHeader.slice(7).trim());
  }
}
