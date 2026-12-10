import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration, { validerEnvironnement } from './config/configuration';
import { AuthModule } from './auth/auth.module';
import { ChauffeursModule } from './chauffeurs/chauffeurs.module';
import { DatabaseModule } from './database/database.module';
import { LignesModule } from './lignes/lignes.module';
import { RedisModule } from './redis/redis.module';
import { ReservationsModule } from './reservations/reservations.module';
import { SanteController } from './sante/sante.controller';
import { ServicesTaxiModule } from './services-taxi/services-taxi.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Le .env est à la racine du dépôt ; dans Docker, compose fournit les variables.
      envFilePath: ['../.env'],
      load: [configuration],
      validate: validerEnvironnement,
    }),
    DatabaseModule,
    RedisModule,
    AuthModule,
    ChauffeursModule,
    LignesModule,
    ServicesTaxiModule,
    ReservationsModule,
  ],
  controllers: [SanteController],
})
export class AppModule {}
