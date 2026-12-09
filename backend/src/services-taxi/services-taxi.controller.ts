import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { ChangerLigneDto, DemarrerServiceDto } from './dto/service.dto';
import { ServicesTaxiService } from './services-taxi.service';

@Roles('CHAUFFEUR')
@Controller('services')
export class ServicesTaxiController {
  constructor(private readonly services: ServicesTaxiService) {}

  @Post()
  demarrer(@UtilisateurCourant() u: UtilisateurConnecte, @Body() dto: DemarrerServiceDto) {
    return this.services.demarrer(u.id, dto);
  }

  @Get('courant')
  courant(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.services.courant(u.id);
  }

  @Patch('courant/ligne')
  changerLigne(@UtilisateurCourant() u: UtilisateurConnecte, @Body() dto: ChangerLigneDto) {
    return this.services.changerLigne(u.id, dto.ligneId);
  }

  @Post('courant/fin')
  @HttpCode(200)
  terminer(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.services.terminer(u.id);
  }
}
