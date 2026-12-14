import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { ChangerLigneDto, CorrigerPlacesDto, DemarrerServiceDto } from './dto/service.dto';
import { ServicesTaxiService } from './services-taxi.service';

@Roles('CHAUFFEUR')
@Controller('services')
export class ServicesTaxiController {
  constructor(private readonly services: ServicesTaxiService) {}

  @Post()
  demarrer(@UtilisateurCourant() u: UtilisateurConnecte, @Body() dto: DemarrerServiceDto) {
    return this.services.demarrer(u.id, dto);
  }

  /** D1 a (5C). */
  @Get('vehicules')
  vehicules(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.services.vehicules(u.id);
  }

  @Get('courant')
  courant(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.services.courant(u.id);
  }

  @Patch('courant/ligne')
  changerLigne(@UtilisateurCourant() u: UtilisateurConnecte, @Body() dto: ChangerLigneDto) {
    return this.services.changerLigne(u.id, dto.ligneId);
  }

  /** RM-02 / EF-18 : +1 ou −1 sur les places occupées, en un appui. */
  @Patch('courant/places')
  corrigerPlaces(@UtilisateurCourant() u: UtilisateurConnecte, @Body() dto: CorrigerPlacesDto) {
    return this.services.corrigerPlaces(u.id, dto.delta);
  }

  @Post('courant/fin')
  @HttpCode(200)
  terminer(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.services.terminer(u.id);
  }
}
