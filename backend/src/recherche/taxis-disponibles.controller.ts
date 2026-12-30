import { Controller, Get, ParseUUIDPipe, Query } from '@nestjs/common';
import { Roles } from '../auth/decorateurs';
import { TaxisDisponiblesService } from './taxis-disponibles.service';

@Controller('taxis')
export class TaxisDisponiblesController {
  constructor(private readonly taxis: TaxisDisponiblesService) {}

  /**
   * EF-84. Réservée au CLIENT : l'administration a sa propre carte (GET /admin/taxis, EF-70).
   * « ouvert » : service dont la fiche est ouverte, gardé dans la réponse même s'il est complet.
   */
  @Get('disponibles')
  @Roles('CLIENT')
  disponibles(@Query('ouvert', new ParseUUIDPipe({ optional: true })) ouvert?: string) {
    return this.taxis.lister(ouvert);
  }
}
