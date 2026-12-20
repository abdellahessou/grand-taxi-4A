import { Body, Controller, Delete, Get, HttpCode, Patch, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { PermisAvecMotDePasseTemporaire, Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { ChangementMotDePasseDto, SuppressionCompteDto } from './dto/comptes.dto';
import { MoiService } from './moi.service';

/** Partie 6-A : profil de l'utilisateur connecté (EF-51, EF-55, EF-56). */
@Controller('moi')
export class MoiController {
  constructor(private readonly moi: MoiService) {}

  @PermisAvecMotDePasseTemporaire()
  @Get()
  profil(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.moi.profil(u);
  }

  /** Limité à 5 requêtes par minute, comme /auth (D9a) : l'ancien mot de passe est vérifié. */
  @PermisAvecMotDePasseTemporaire()
  @UseGuards(ThrottlerGuard)
  @Patch('mot-de-passe')
  changerMotDePasse(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Body() dto: ChangementMotDePasseDto,
  ) {
    return this.moi.changerMotDePasse(u, dto.ancien, dto.nouveau);
  }

  /** EF-55, D7 a. Le chauffeur passe par le support : son compte est géré par l'ADMIN (RM-19). */
  @Roles('CLIENT')
  @UseGuards(ThrottlerGuard)
  @Delete()
  @HttpCode(204)
  async supprimer(@UtilisateurCourant() u: UtilisateurConnecte, @Body() dto: SuppressionCompteDto) {
    await this.moi.supprimer(u, dto.motDePasse);
  }
}
