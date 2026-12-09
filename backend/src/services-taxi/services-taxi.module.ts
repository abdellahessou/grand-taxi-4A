import { Module } from '@nestjs/common';
import { ServicesTaxiController } from './services-taxi.controller';
import { ServicesTaxiService } from './services-taxi.service';

@Module({
  controllers: [ServicesTaxiController],
  providers: [ServicesTaxiService],
})
export class ServicesTaxiModule {}
