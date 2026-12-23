import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { ApresCourseService } from './apres-course.service';
import { EvaluationDto, SignalementDto } from './dto/apres-course.dto';
import { CreerReservationDto } from './dto/reservation.dto';
import { Evenement } from './etats';
import { ReservationsService } from './reservations.service';

@Controller()
export class ReservationsController {
  constructor(
    private readonly reservations: ReservationsService,
    private readonly apresCourse: ApresCourseService,
  ) {}

  /** A1 / EF-11 : note du chauffeur, une fois, après une course TERMINEE. */
  @Post('reservations/:id/evaluation')
  @Roles('CLIENT')
  evaluer(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EvaluationDto,
  ) {
    return this.apresCourse.evaluer(id, u.id, dto.note);
  }

  /** A2 / EF-12 : signalement du chauffeur, une fois par réservation acceptée. */
  @Post('reservations/:id/signalement')
  @Roles('CLIENT')
  signaler(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SignalementDto,
  ) {
    return this.apresCourse.signaler(id, u.id, dto.motif);
  }

  /** A5 / RM-17 : « Je descends ici », pendant À bord. */
  @Patch('reservations/:id/point-depose')
  @Roles('CLIENT')
  async changerPointDepose(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reservations.pourClient(await this.reservations.changerPointDepose(id, u.id));
  }

  /** EF-05. 201 à la création ; 200 si la même clé d'idempotence est rejouée (D5c). */
  @Post('reservations')
  @Roles('CLIENT')
  async creer(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Body() dto: CreerReservationDto,
    @Res({ passthrough: true }) res: { status(code: number): unknown },
  ) {
    const { reservation, rejouee } = await this.reservations.creer(u.id, dto);
    res.status(rejouee ? 200 : 201);
    return this.reservations.pourClient(reservation);
  }

  @Get('reservations/courante')
  @Roles('CLIENT')
  async courante(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.reservations.pourClient(await this.reservations.courante(u.id));
  }

  @Get('reservations')
  @Roles('CLIENT')
  historique(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.reservations.historique(u.id);
  }

  @Get('reservations/:id')
  @Roles('CLIENT', 'CHAUFFEUR', 'ADMIN', 'SUPPORT')
  async detail(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const r = await this.reservations.detail(id, u);
    // EF-65 (6-D) : ni le chauffeur, ni l'ADMIN, ni le SUPPORT ne reçoivent l'immatriculation ici.
    if (u.role === 'CLIENT') return this.reservations.pourClient(r);
    // 6-E : seul le client reçoit ses points exacts.
    const vue =
      u.role === 'CHAUFFEUR'
        ? await this.reservations.pourChauffeur(r)
        : await this.reservations.pourAdministration(r);
    return { ...vue, transitions: r.transitions };
  }

  @Get('services/courant/reservations')
  @Roles('CHAUFFEUR')
  actifs(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.reservations.actifsDuChauffeur(u.id);
  }

  /** D6 a (5C) : terminus, tout le monde descend (refusé à plus de terminus_distance_m). */
  @Post('services/courant/terminus')
  @Roles('CHAUFFEUR')
  @HttpCode(200)
  terminus(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.reservations.terminus(u.id);
  }

  /** EF-17 / RM-15. */
  @Post('reservations/:id/accepter')
  @Roles('CHAUFFEUR')
  @HttpCode(200)
  accepter(@UtilisateurCourant() u: UtilisateurConnecte, @Param('id', ParseUUIDPipe) id: string) {
    return this.actionChauffeur(id, 'accepter', u);
  }

  @Post('reservations/:id/refuser')
  @Roles('CHAUFFEUR')
  @HttpCode(200)
  refuser(@UtilisateurCourant() u: UtilisateurConnecte, @Param('id', ParseUUIDPipe) id: string) {
    return this.actionChauffeur(id, 'refuser', u);
  }

  /** EF-08 / RM-08 : annulation par le client jusqu'à À bord. */
  @Post('reservations/:id/annuler')
  @Roles('CLIENT')
  @HttpCode(200)
  async annuler(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reservations.pourClient(await this.action(id, 'annulerClient', u));
  }

  /** Abandon par le chauffeur, refusé si le taxi roule (D10d). */
  @Post('reservations/:id/abandonner')
  @Roles('CHAUFFEUR')
  @HttpCode(200)
  abandonner(@UtilisateurCourant() u: UtilisateurConnecte, @Param('id', ParseUUIDPipe) id: string) {
    return this.actionChauffeur(id, 'abandonner', u);
  }

  /** EF-20 / RM-06 : un appui, les places réservées deviennent occupées. */
  @Post('reservations/:id/prise-en-charge')
  @Roles('CHAUFFEUR')
  @HttpCode(200)
  prendreEnCharge(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.actionChauffeur(id, 'prendreEnCharge', u);
  }

  /** EF-21 / RM-06 : dépose confirmée, les places se libèrent. */
  @Post('reservations/:id/depose')
  @Roles('CHAUFFEUR')
  @HttpCode(200)
  deposer(@UtilisateurCourant() u: UtilisateurConnecte, @Param('id', ParseUUIDPipe) id: string) {
    return this.actionChauffeur(id, 'deposer', u);
  }

  /** EF-22 / RM-07 : client absent, après 2 min d'attente au point de prise en charge (D10d). */
  @Post('reservations/:id/absent')
  @Roles('CHAUFFEUR')
  @HttpCode(200)
  marquerAbsent(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.actionChauffeur(id, 'marquerAbsent', u);
  }

  private async actionChauffeur(id: string, evenement: Evenement, u: UtilisateurConnecte) {
    return this.reservations.pourChauffeur(await this.action(id, evenement, u));
  }

  private action(id: string, evenement: Evenement, u: UtilisateurConnecte) {
    return this.reservations.appliquer(id, evenement, u);
  }
}
