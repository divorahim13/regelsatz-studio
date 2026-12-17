import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { OidcService, VerifiedJwtClaims } from './oidc.service';

export const REQUIRED_ROLE_KEY = 'required_oidc_role';
export const RequireRole = (role: 'dtp_engineer' | 'publikations_pruefer') =>
  SetMetadata(REQUIRED_ROLE_KEY, role);

export interface AuthenticatedRequest extends Request {
  oidcUser?: VerifiedJwtClaims;
}

@Injectable()
export class BearerAuthGuard implements CanActivate {
  constructor(
    @Inject(OidcService) private readonly oidc: OidcService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authentifizierung erforderlich (Bearer JWT mit OIDC PKCE S256).');
    }

    const token = authHeader.slice(7).trim();
    const claims = this.oidc.verifyBearerToken(token);
    req.oidcUser = claims;

    const requiredRole = this.reflector.getAllAndOverride<string | undefined>(REQUIRED_ROLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredRole && !claims.roles.includes(requiredRole)) {
      throw new ForbiddenException(
        `Zugriff verweigert: Rolle '${requiredRole}' erforderlich (aktiv: '${claims.roles[0]}').`,
      );
    }
    return true;
  }
}
