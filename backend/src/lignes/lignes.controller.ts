import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { ActivationLigneDto } from './dto/lignes.dto';
import { LignesService } from './lignes.service';

@Controller()
export class LignesController {
  constructor(private readonly lignes: LignesService) {}

  @Get('lignes')
  lister(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.lignes.lister(u.role === 'ADMIN');
  }

  @Get('lignes/:id')
  detail(@Param('id', ParseUUIDPipe) id: string, @UtilisateurCourant() u: UtilisateurConnecte) {
    return this.lignes.detail(id, u.role === 'ADMIN');
  }

  /** Le corps est un FeatureCollection brut : il est validé par analyserGeojson, pas par un DTO. */
  @Roles('ADMIN')
  @Post('admin/lignes')
  importer(@Body() geojson: unknown) {
    return this.lignes.importer(geojson);
  }

  @Roles('ADMIN')
  @Patch('admin/lignes/:id')
  activer(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ActivationLigneDto) {
    return this.lignes.activer(id, dto.active);
  }
}
