import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { DetectionService } from './detection.service';
import { DeviationService } from './deviation.service';
import { DiffusionService } from './diffusion.service';
import { PositionsService } from './positions.service';
import { SuiviService } from './suivi.service';
import { SurveillanceService } from './surveillance.service';
import { TempsReelGateway } from './temps-reel.gateway';

@Module({
  imports: [ReservationsModule, NotificationsModule],
  providers: [
    DiffusionService,
    PositionsService,
    DetectionService,
    DeviationService,
    SurveillanceService,
    SuiviService,
    TempsReelGateway,
  ],
  exports: [DiffusionService, SurveillanceService, DeviationService],
})
export class TempsReelModule {}
