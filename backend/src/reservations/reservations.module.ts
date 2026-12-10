import { Module } from '@nestjs/common';
import { ExpirationService } from './expiration.service';
import { ReservationsController } from './reservations.controller';
import { ReservationsService } from './reservations.service';

@Module({
  controllers: [ReservationsController],
  providers: [ReservationsService, ExpirationService],
  exports: [ReservationsService],
})
export class ReservationsModule {}
