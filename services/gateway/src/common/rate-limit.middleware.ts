import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAtMs: number;
}

@Injectable()
export class RateLimitMiddleware implements NestMiddleware {
  private readonly buckets = new Map<string, Bucket>();
  private readonly windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000);
  private readonly maxRequests = Number(process.env.RATE_LIMIT_MAX ?? 180);

  use(req: Request, res: Response, next: NextFunction): void {
    // Allow liveness/readiness probes without rate-limit depletion
    if (req.path === '/health' || req.path === '/ready') {
      next();
      return;
    }

    const key = `${req.ip ?? '127.0.0.1'}:${req.headers['x-rate-limit-bucket'] ?? 'default'}`;
    const now = Date.now();
    const existing = this.buckets.get(key);

    if (!existing || existing.resetAtMs <= now) {
      this.buckets.set(key, { count: 1, resetAtMs: now + this.windowMs });
      res.setHeader('X-RateLimit-Limit', String(this.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, this.maxRequests - 1)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, this.maxRequests - existing.count);
    res.setHeader('X-RateLimit-Limit', String(this.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (existing.count > this.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        statusCode: 429,
        message: 'Zu viele Anfragen (Rate-Limit überschritten). Bitte kurz warten und erneut versuchen.',
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    next();
  }
}
