import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { BearerAuthGuard } from './auth/bearer-auth.guard';
import { OidcController } from './auth/oidc.controller';
import { OidcService } from './auth/oidc.service';
import { RateLimitMiddleware } from './common/rate-limit.middleware';
import { DatabaseService } from './database/database.service';
import { SolverClientService } from './studio/solver-client.service';
import { StudioController } from './studio/studio.controller';
import { StudioService } from './studio/studio.service';

@Module({
  controllers: [OidcController, StudioController],
  providers: [
    DatabaseService,
    OidcService,
    BearerAuthGuard,
    SolverClientService,
    StudioService,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RateLimitMiddleware).forRoutes('*');
  }
}
