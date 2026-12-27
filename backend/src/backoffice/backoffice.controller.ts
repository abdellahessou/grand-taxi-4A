import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { BackofficeService } from './backoffice.service';
import { CarteService } from './carte.service';
import {
  FiltreAnnulationsDto,
  FiltreEvaluationsDto,
  FiltreSignalementsDto,
  FiltreStatistiquesDto,
  FiltreUtilisateursDto,
  MasquageDto,
  RechercheEvaluationsDto,
  RechercheUtilisateursDto,
  StatutSignalementDto,
  ValeurParametreDto,
} from './dto/backoffice.dto';
import { PrevisionService } from './prevision.service';

/** Filtre facultatif « true » ou « false » d'une adresse. */
const booleen = (v: 'true' | 'false' | undefined) => (v === undefined ? undefined : v === 'true');

/**
 * Partie 5D. HR-9 / P5 : le support partage le back-office avec des droits réduits ;
 * l'administrateur hérite de ses droits (diagramme 02).
 */
@Controller('admin')
export class BackofficeController {
  constructor(
    private readonly bo: BackofficeService,
    private readonly carte: CarteService,
    private readonly prevision: PrevisionService,
  ) {}

  @Roles('ADMIN', 'SUPPORT')
  @Get('utilisateurs')
  utilisateurs(@Query() f: FiltreUtilisateursDto, @UtilisateurCourant() u: UtilisateurConnecte) {
    return this.bo.utilisateurs(f, booleen(f.suspendu), u.role);
  }

  /** Nombres de « Tous / Actifs / Suspendus » pour la même recherche, sans la limite de 50. */
  @Roles('ADMIN', 'SUPPORT')
  @Get('utilisateurs/compteurs')
  compteursUtilisateurs(@Query() f: RechercheUtilisateursDto) {
    return this.bo.compteursUtilisateurs(f);
  }

  @Roles('ADMIN', 'SUPPORT')
  @Get('signalements')
  signalements(@Query() f: FiltreSignalementsDto) {
    return this.bo.signalements(f.statut);
  }

  @Roles('ADMIN', 'SUPPORT')
  @Get('signalements/compteurs')
  compteursSignalements() {
    return this.bo.compteursSignalements();
  }

  @Roles('ADMIN', 'SUPPORT')
  @Patch('signalements/:id')
  traiter(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StatutSignalementDto,
    @UtilisateurCourant() u: UtilisateurConnecte,
  ) {
    return this.bo.traiterSignalement(id, dto.statut, u.id);
  }

  @Roles('ADMIN', 'SUPPORT')
  @Get('evaluations')
  evaluations(@Query() f: FiltreEvaluationsDto) {
    return this.bo.evaluations(f, booleen(f.masquee));
  }

  /** Compteurs, moyenne et répartition des notes, sans la limite de 200. */
  @Roles('ADMIN', 'SUPPORT')
  @Get('evaluations/resume')
  resumeEvaluations(@Query() f: RechercheEvaluationsDto) {
    return this.bo.resumeEvaluations(f);
  }

  @Roles('ADMIN', 'SUPPORT')
  @Patch('evaluations/:reservationId')
  masquer(@Param('reservationId', ParseUUIDPipe) reservationId: string, @Body() dto: MasquageDto) {
    return this.bo.masquer(reservationId, dto.masquee);
  }

  @Roles('ADMIN', 'SUPPORT')
  @Get('annulations')
  annulations(@Query() f: FiltreAnnulationsDto) {
    return this.bo.annulations(f.jours, f.min);
  }

  @Roles('ADMIN')
  @Get('parametres')
  parametres() {
    return this.bo.listerParametres();
  }

  @Roles('ADMIN')
  @Patch('parametres/:cle')
  modifierParametre(
    @Param('cle') cle: string,
    @Body() dto: ValeurParametreDto,
    @UtilisateurCourant() u: UtilisateurConnecte,
  ) {
    return this.bo.modifierParametre(cle, dto.valeur, u.id);
  }

  @Roles('ADMIN')
  @Get('statistiques')
  statistiques(@Query() f: FiltreStatistiquesDto) {
    return this.bo.statistiques(f.du, f.au, f.ligneId);
  }

  /** EF-45 (6-E) : prévision et demande de l'historique simulé, MAE calculées depuis la base. */
  @Roles('ADMIN')
  @Get('previsions')
  previsions() {
    return this.prevision.demande();
  }

  @Roles('ADMIN')
  @Get('villes')
  villes() {
    return this.bo.villes();
  }

  /**
   * EF-70 (6-D) : carte en direct. ADMIN seulement : suivre la position des chauffeurs n'est
   * pas utile à la modération (minimisation des données, loi 09-08).
   */
  @Roles('ADMIN')
  @Get('taxis')
  taxis() {
    return this.carte.taxis();
  }
}
