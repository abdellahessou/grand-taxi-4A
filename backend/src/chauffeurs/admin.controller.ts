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
import { AdminService } from './admin.service';
import { CreationChauffeurService } from './creation-chauffeur.service';
import { CreationChauffeurDto } from './dto/creation.dto';
import { FiltreChauffeursDto, StatutDto, SuspensionDto } from './dto/admin.dto';

@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly creation: CreationChauffeurService,
  ) {}

  /** EF-50 / RM-19 : remplace l'ancienne route publique POST /auth/inscription/chauffeur. */
  @Roles('ADMIN')
  @Post('chauffeurs')
  creer(@Body() dto: CreationChauffeurDto) {
    return this.creation.creer(dto);
  }

  /** EF-54 / RM-22 : permis et agréments à échéance (30 jours) ou expirés. */
  @Roles('ADMIN')
  @Get('echeances')
  echeances() {
    return this.admin.echeances();
  }

  /** EF-59 / RM-20 : mot de passe oublié, traité par le support. */
  @Roles('ADMIN', 'SUPPORT')
  @Post('utilisateurs/:id/mot-de-passe-temporaire')
  @HttpCode(200)
  reinitialiser(
    @Param('id', ParseUUIDPipe) id: string,
    @UtilisateurCourant() u: UtilisateurConnecte,
  ) {
    return this.admin.reinitialiserMotDePasse(id, u.id);
  }

  @Roles('ADMIN')
  @Get('chauffeurs')
  lister(@Query() filtre: FiltreChauffeursDto) {
    return this.admin.listerChauffeurs(filtre.statut);
  }

  @Roles('ADMIN')
  @Patch('chauffeurs/:id/statut')
  statutChauffeur(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StatutDto) {
    return this.admin.changerStatut('chauffeur', id, dto.statut);
  }

  @Roles('ADMIN')
  @Patch('vehicules/:id/statut')
  statutVehicule(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StatutDto) {
    return this.admin.changerStatut('vehicule', id, dto.statut);
  }

  @Roles('ADMIN')
  @Patch('agrements/:id/statut')
  statutAgrement(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StatutDto) {
    return this.admin.changerStatut('agrement', id, dto.statut);
  }

  /** P5 / HR-9 : le support partage ce back-office avec des droits réduits. */
  @Roles('ADMIN', 'SUPPORT')
  @Patch('utilisateurs/:id/suspension')
  suspendre(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspensionDto,
    @UtilisateurCourant() u: UtilisateurConnecte,
  ) {
    return this.admin.suspendre(id, dto.suspendu, u.id);
  }
}
