import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration, { validerEnvironnement } from './config/configuration';
import { AuthModule } from './auth/auth.module';
import { BackofficeModule } from './backoffice/backoffice.module';
import { ChauffeursModule } from './chauffeurs/chauffeurs.module';
import { DatabaseModule } from './database/database.module';
import { EtatTaxiModule } from './etat-taxi/etat-taxi.store';
import { LignesModule } from './lignes/lignes.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OsrmModule } from './osrm/osrm.service';
import { ParametresModule } from './parametres/parametres.service';
import { RechercheModule } from './recherche/recherche.module';
import { RedisModule } from './redis/redis.module';
import { ReservationsModule } from './reservations/reservations.module';
import { SanteController } from './sante/sante.controller';
import { ServicesTaxiModule } from './services-taxi/services-taxi.module';
import { TempsReelModule } from './temps-reel/temps-reel.module';

@Module({
  imports: [
    BackofficeModule,
    ConfigModule.forRoot({
      isGlobal: true,
      // Le .env est à la racine du dépôt ; dans Docker, compose fournit les variables.
      envFilePath: ['../.env'],
      load: [configuration],
      validate: validerEnvironnement,
    }),
    DatabaseModule,
    RedisModule,
    // 4D : modules globaux du temps réel (seuils, état vivant Redis, OSRM).
    ParametresModule,
    EtatTaxiModule,
    OsrmModule,
    AuthModule,
    ChauffeursModule,
    LignesModule,
    ServicesTaxiModule,
    ReservationsModule,
    NotificationsModule,
    TempsReelModule,
    RechercheModule,
  ],
  controllers: [SanteController],
})
export class AppModule {}
