import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import {
  ChangerLigneDto,
  CorrigerPlacesDto,
  DemarrerServiceDto,
  PageServicesDto,
} from './dto/service.dto';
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

  /** EF-57 (6-A) : historique paginé, 20 services par page par défaut, 50 au plus. */
  @Get()
  historique(@UtilisateurCourant() u: UtilisateurConnecte, @Query() q: PageServicesDto) {
    return this.services.historique(u.id, q.page ?? 1, q.taille ?? 20);
  }

  /**
   * EF-58 (6-A). Déclarée en dernier et avec ParseUUIDPipe : « courant » et « vehicules » ne
   * sont jamais pris pour un identifiant.
   */
  @Get(':id')
  detail(@UtilisateurCourant() u: UtilisateurConnecte, @Param('id', ParseUUIDPipe) id: string) {
    return this.services.detailPasse(u.id, id);
  }
}
