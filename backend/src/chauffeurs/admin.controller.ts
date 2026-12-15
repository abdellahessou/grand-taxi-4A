import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { AdminService } from './admin.service';
import { FiltreChauffeursDto, StatutDto, SuspensionDto } from './dto/admin.dto';

@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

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
