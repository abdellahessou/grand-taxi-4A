import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration, { validerEnvironnement } from './config/configuration';
import { AuthModule } from './auth/auth.module';
import { BackofficeModule } from './backoffice/backoffice.module';
import { ChauffeursModule } from './chauffeurs/chauffeurs.module';
import { ComptesModule } from './comptes/comptes.module';
import { DatabaseModule } from './database/database.module';
import { EtatTaxiModule } from './etat-taxi/etat-taxi.store';
import { LignesModule } from './lignes/lignes.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OsrmModule } from './osrm/osrm.service';
import { ParametresModule } from './parametres/parametres.service';
import { PropositionsModule } from './propositions/propositions.module';
import { RechercheModule } from './recherche/recherche.module';
import { RedisModule } from './redis/redis.module';
import { ReservationsModule } from './reservations/reservations.module';
import { SanteController } from './sante/sante.controller';
import { ServicesTaxiModule } from './services-taxi/services-taxi.module';
import { SmsModule } from './sms/sms';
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
    // 6-A : SMS (adaptateur journal) et comptes (profil, mots de passe temporaires).
    SmsModule,
    ComptesModule,
    ChauffeursModule,
    LignesModule,
    ServicesTaxiModule,
    ReservationsModule,
    NotificationsModule,
    TempsReelModule,
    RechercheModule,
    // Clients en attente et propositions du chauffeur (EF-86 à EF-89).
    PropositionsModule,
  ],
  controllers: [SanteController],
})
export class AppModule {}
