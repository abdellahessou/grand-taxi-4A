import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { TempsReelModule } from '../temps-reel/temps-reel.module';
import { ClotureModule } from './cloture.service';
import { ExpirationPropositionsService } from './expiration-propositions.service';
import { PropositionsController } from './propositions.controller';
import { PropositionsService } from './propositions.service';
import { SuiviPropositionsService } from './suivi-propositions.service';

/** EF-86 à EF-89 : clients en attente et propositions du chauffeur. */
@Module({
  imports: [ClotureModule, ReservationsModule, TempsReelModule, NotificationsModule],
  controllers: [PropositionsController],
  providers: [PropositionsService, ExpirationPropositionsService, SuiviPropositionsService],
  exports: [PropositionsService],
})
export class PropositionsModule {}
