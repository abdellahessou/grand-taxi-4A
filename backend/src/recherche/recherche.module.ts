import { Module } from '@nestjs/common';
import { RechercheController } from './recherche.controller';
import { RechercheService } from './recherche.service';
import { TaxisDisponiblesController } from './taxis-disponibles.controller';
import { TaxisDisponiblesService } from './taxis-disponibles.service';

@Module({
  controllers: [RechercheController, TaxisDisponiblesController],
  providers: [RechercheService, TaxisDisponiblesService],
})
export class RechercheModule {}
