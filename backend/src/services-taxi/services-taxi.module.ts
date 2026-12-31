import { Module } from '@nestjs/common';
import { ClotureModule } from '../propositions/cloture.service';
import { ServicesTaxiController } from './services-taxi.controller';
import { ServicesTaxiService } from './services-taxi.service';

@Module({
  imports: [ClotureModule],
  controllers: [ServicesTaxiController],
  providers: [ServicesTaxiService],
})
export class ServicesTaxiModule {}
