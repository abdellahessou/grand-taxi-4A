import { ApresCourseService } from './apres-course.service';
import { Module } from '@nestjs/common';
import { ExpirationService } from './expiration.service';
import { ReservationsController } from './reservations.controller';
import { ReservationsService } from './reservations.service';

@Module({
  controllers: [ReservationsController],
  providers: [ReservationsService, ExpirationService, ApresCourseService],
  exports: [ReservationsService],
})
export class ReservationsModule {}
