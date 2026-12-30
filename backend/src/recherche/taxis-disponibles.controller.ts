import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/decorateurs';
import { TaxisDisponiblesService } from './taxis-disponibles.service';

@Controller('taxis')
export class TaxisDisponiblesController {
  constructor(private readonly taxis: TaxisDisponiblesService) {}

  /** EF-84. Réservée au CLIENT : l'administration a sa propre carte (GET /admin/taxis, EF-70). */
  @Get('disponibles')
  @Roles('CLIENT')
  disponibles() {
    return this.taxis.lister();
  }
}
