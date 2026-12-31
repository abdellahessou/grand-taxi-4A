import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { ReservationsService } from '../reservations/reservations.service';
import { AttenteDto, ProposerDto } from './dto/proposition.dto';
import { PropositionsService } from './propositions.service';

@Controller()
export class PropositionsController {
  constructor(
    private readonly propositions: PropositionsService,
    private readonly reservations: ReservationsService,
  ) {}

  /** EF-86 : « Je cherche un taxi ». PUT, car l'app renvoie la même demande toutes les 20 s. */
  @Put('attente')
  @Roles('CLIENT')
  attendre(@UtilisateurCourant() u: UtilisateurConnecte, @Body() dto: AttenteDto) {
    return this.propositions.attendre(u.id, dto);
  }

  @Delete('attente')
  @Roles('CLIENT')
  @HttpCode(204)
  arreter(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.propositions.arreterAttente(u.id);
  }

  /** EF-87. */
  @Get('services/courant/clients-en-attente')
  @Roles('CHAUFFEUR')
  clients(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.propositions.clientsEnAttente(u.id);
  }

  @Get('services/courant/proposition')
  @Roles('CHAUFFEUR')
  couranteChauffeur(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.propositions.couranteChauffeur(u.id);
  }

  /** EF-88. 201 à la création ; 200 si la même proposition est déjà en attente. */
  @Post('propositions')
  @Roles('CHAUFFEUR')
  async proposer(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Body() dto: ProposerDto,
    @Res({ passthrough: true }) res: { status(code: number): unknown },
  ) {
    const { proposition, rejouee } = await this.propositions.proposer(u.id, dto.attenteId);
    res.status(rejouee ? 200 : 201);
    return proposition;
  }

  @Post('propositions/:id/annuler')
  @Roles('CHAUFFEUR')
  @HttpCode(200)
  annuler(@UtilisateurCourant() u: UtilisateurConnecte, @Param('id', ParseUUIDPipe) id: string) {
    return this.propositions.retirer(id, u.id);
  }

  @Get('propositions/courante')
  @Roles('CLIENT')
  couranteClient(@UtilisateurCourant() u: UtilisateurConnecte) {
    return this.propositions.couranteClient(u.id);
  }

  /** EF-89 : Oui. Renvoie la réservation créée, déjà acceptée. */
  @Post('propositions/:id/accepter')
  @Roles('CLIENT')
  @HttpCode(200)
  async accepter(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.reservations.pourClient(await this.propositions.accepter(id, u.id));
  }

  /** EF-89 : Non. */
  @Post('propositions/:id/refuser')
  @Roles('CLIENT')
  @HttpCode(200)
  refuser(@UtilisateurCourant() u: UtilisateurConnecte, @Param('id', ParseUUIDPipe) id: string) {
    return this.propositions.refuser(id, u.id);
  }
}
