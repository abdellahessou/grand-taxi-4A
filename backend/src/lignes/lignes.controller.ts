import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { ModificationLigneDto, RenommageArretDto, TarifsLigneDto } from './dto/lignes.dto';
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
  importer(@Body() geojson: unknown, @UtilisateurCourant() u: UtilisateurConnecte) {
    return this.lignes.importer(geojson, u.id);
  }

  /** 5D : activation ; 6-B : renommage, et désactivation refusée s'il reste un service ouvert. */
  @Roles('ADMIN')
  @Patch('admin/lignes/:id')
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModificationLigneDto,
    @UtilisateurCourant() u: UtilisateurConnecte,
  ) {
    return this.lignes.modifier(id, dto, u.id);
  }

  /** 6-B : seulement une ligne qui n'a jamais servi (sinon 409 LIGNE_UTILISEE). */
  @Roles('ADMIN')
  @Delete('admin/lignes/:id')
  @HttpCode(204)
  async supprimer(@Param('id', ParseUUIDPipe) id: string) {
    await this.lignes.supprimer(id);
  }

  /** EF-72 (6-B) : tarifs de jour et de nuit. */
  @Roles('ADMIN')
  @Put('admin/lignes/:id/tarifs')
  modifierTarifs(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TarifsLigneDto,
    @UtilisateurCourant() u: UtilisateurConnecte,
  ) {
    return this.lignes.modifierTarifs(id, dto.tarifDh, dto.tarifNuitDh, u.id);
  }

  @Roles('ADMIN')
  @Get('admin/lignes/:id/tarifs')
  historiqueTarifs(@Param('id', ParseUUIDPipe) id: string) {
    return this.lignes.historiqueTarifs(id);
  }

  /** 6-B (P2) : export au format de l'import. */
  @Roles('ADMIN')
  @Get('admin/lignes/:id/geojson')
  geojson(@Param('id', ParseUUIDPipe) id: string) {
    return this.lignes.geojson(id);
  }

  @Roles('ADMIN')
  @Patch('admin/arrets/:id')
  renommerArret(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenommageArretDto,
    @UtilisateurCourant() u: UtilisateurConnecte,
  ) {
    return this.lignes.renommerArret(id, dto.nom, u.id);
  }
}
