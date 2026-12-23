import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtGarde, RolesGarde } from './gardes';
import { JetonsService } from './jetons.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('jwtSecret'),
        signOptions: { algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 5 }],
      errorMessage: 'Trop de tentatives. Attendez une minute.',
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JetonsService,
    // Ordre important : JwtGarde remplit req.utilisateur, RolesGarde le lit.
    { provide: APP_GUARD, useClass: JwtGarde },
    { provide: APP_GUARD, useClass: RolesGarde },
  ],
  exports: [JetonsService],
})
export class AuthModule {}
