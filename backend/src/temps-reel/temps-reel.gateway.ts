import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { JetonsService } from '../auth/jetons.service';
import type { UtilisateurConnecte } from '../auth/types';
import { DatabaseService } from '../database/database.module';
import { EtatTaxiStore } from '../etat-taxi/etat-taxi.store';
import { ParametresService } from '../parametres/parametres.service';
import { DiffusionService, salleSuivi, salleUtilisateur } from './diffusion.service';
import { AccusePosition, PositionsService } from './positions.service';
import { absentPossibleDansS } from './regles';
import { reprisePosition } from './reprise-position';

/** Événements sans typage strict (la charge de chaque événement est documentée à part). */
type Evenements = Record<string, (...args: unknown[]) => void>;
type SocketAuthentifie = Socket<
  Evenements,
  Evenements,
  Evenements,
  { utilisateur: UtilisateurConnecte; expireLe: number }
>;

/**
 * D1d / D4d. Le WebSocket ne fait que pousser l'état (positions, transitions) ; toutes les
 * actions restent en REST, avec leurs gardes, leur idempotence et leurs codes HTTP. Seule la
 * position du chauffeur monte par le WebSocket : une requête HTTP toutes les 5 s par taxi
 * coûterait un en-tête et une vérification de jeton à chaque fois.
 * Même port que l'API REST. CORS (5A, D5) : réglé par CORS_ORIGINES dans AdaptateurSocketIo
 * (config/cors.ts), désactivé quand la variable est vide.
 */
@WebSocketGateway()
export class TempsReelGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(TempsReelGateway.name);

  constructor(
    private readonly jetons: JetonsService,
    private readonly db: DatabaseService,
    private readonly etatTaxi: EtatTaxiStore,
    private readonly diffusion: DiffusionService,
    private readonly positions: PositionsService,
    private readonly parametres: ParametresService,
  ) {}

  /**
   * D3d : le jeton d'accès est vérifié à la poignée de main (auth.token). Un refus arrive au
   * client comme « connect_error » avec ce message ; l'app renouvelle alors son jeton
   * (POST /auth/rafraichir) puis se reconnecte.
   */
  afterInit(serveur: Server): void {
    serveur.use((socket, next) => {
      const jeton: unknown = (socket.handshake.auth as Record<string, unknown> | undefined)?.token;
      if (typeof jeton !== 'string' || jeton.length === 0) {
        next(new Error('Jeton manquant'));
        return;
      }
      this.jetons
        .verifierAccesAvecExpiration(jeton)
        .then(({ utilisateur, expireLe }) => {
          const s = socket as SocketAuthentifie;
          s.data.utilisateur = utilisateur;
          s.data.expireLe = expireLe;
          next();
        })
        .catch(() => next(new Error('Jeton invalide ou expiré')));
    });
    this.diffusion.attacher(serveur);
  }

  /**
   * Chaque connexion rejoint la salle de son utilisateur, puis reçoit ce qu'elle a pu manquer
   * pendant une coupure ou un redémarrage de l'app.
   */
  async handleConnection(socket: SocketAuthentifie): Promise<void> {
    const u = socket.data.utilisateur;
    this.programmerExpiration(socket);
    await socket.join(salleUtilisateur(u.id));
    try {
      if (u.role === 'CLIENT') await this.reprendreClient(socket, u.id);
      else if (u.role === 'CHAUFFEUR') await this.reprendreChauffeur(socket, u.id);
    } catch (err) {
      this.logger.error(`Connexion de ${u.id} : ${(err as Error).message}`);
    }
  }

  /**
   * Client dont la réservation est ACCEPTEE ou EN_APPROCHE : il rejoint la salle du taxi et
   * reçoit la dernière position connue. Si le taxi l'attend déjà au point, « taxi:au-point »
   * est renvoyé (6-D) : l'événement d'origine n'est émis qu'une fois. De même, si le taxi est
   * perdu, l'avertissement en cours suit la position (ENF-05, RM-18 : voir reprisePosition).
   *
   * 6-E, même défaut pour RM-16 : l'état de déviation du taxi est renvoyé à chaque connexion,
   * dans les états prévenus par DeviationService (demande en attente et client à bord compris).
   * Il part sur cette connexion seulement, pour la réservation de ce client : ni salle, ni
   * notification push. « taxi:retour-ligne » est envoyé même si le client n'a rien manqué,
   * car le serveur ne sait pas si l'app affiche encore un bandeau d'avant la coupure.
   */
  private async reprendreClient(socket: SocketAuthentifie, clientId: string): Promise<void> {
    const r = await this.db.query<{ id: string; service_id: string; etat: string }>(
      `SELECT id, service_id, etat FROM reservation
        WHERE client_id = $1 AND etat IN ('DEMANDEE', 'ACCEPTEE', 'EN_APPROCHE', 'A_BORD')`,
      [clientId],
    );
    if (r.rows.length === 0) return;
    const { id: reservationId, service_id: serviceId, etat } = r.rows[0];
    const suivi = etat === 'ACCEPTEE' || etat === 'EN_APPROCHE';
    if (suivi) await socket.join(salleSuivi(serviceId));
    const seuils = await this.parametres.seuils();
    const taxi = await this.etatTaxi.lire(serviceId);
    if (taxi) {
      // Aucune attente entre la lecture et l'envoi : un changement d'état survenu après la
      // lecture est diffusé après, et c'est lui que l'app garde.
      socket.emit(taxi.deviation ? 'taxi:deviation' : 'taxi:retour-ligne', {
        serviceId,
        reservationId,
      });
      if (suivi) {
        for (const [nom, charge] of reprisePosition(taxi, seuils)) socket.emit(nom, charge);
      }
    }
    if (!suivi) return;
    if ((await this.etatTaxi.debutAttente(reservationId)) !== null) {
      socket.emit('taxi:au-point', { reservationId });
    }
  }

  /**
   * 6-D. Chauffeur qui attend un client au point : « attente » est renvoyé avec le temps qui
   * reste vraiment, calculé depuis attente_debut (RM-07), et non avec les 2 min entières.
   */
  private async reprendreChauffeur(socket: SocketAuthentifie, chauffeurUid: string): Promise<void> {
    const r = await this.db.query<{ id: string }>(
      `SELECT r.id FROM reservation r
         JOIN service_taxi s ON s.id = r.service_id
         JOIN chauffeur ch ON ch.id = s.chauffeur_id
        WHERE ch.utilisateur_id = $1 AND s.fin IS NULL AND r.etat IN ('ACCEPTEE', 'EN_APPROCHE')`,
      [chauffeurUid],
    );
    if (r.rows.length === 0) return;
    const seuils = await this.parametres.seuils();
    for (const { id: reservationId } of r.rows) {
      const debut = await this.etatTaxi.debutAttente(reservationId);
      if (debut === null) continue;
      socket.emit('attente', {
        reservationId,
        absentPossibleDansS: absentPossibleDansS(debut, Date.now(), seuils),
      });
    }
  }

  /**
   * 4D-2 : une connexion ne survit pas à son jeton (15 min). À l'expiration, le serveur envoie
   * « jeton:expire » puis ferme la connexion ; socket.io ne se reconnecte pas tout seul après
   * une fermeture par le serveur (raison « io server disconnect »). L'app rafraîchit alors son
   * jeton (POST /auth/rafraichir) et se reconnecte avec le nouveau. Sans cela, un compte
   * suspendu ou déconnecté garderait le temps réel tant que la connexion tient.
   */
  private programmerExpiration(socket: SocketAuthentifie): void {
    const minuterie = setTimeout(
      () => {
        socket.emit('jeton:expire');
        socket.disconnect(true);
      },
      Math.max(0, socket.data.expireLe - Date.now()),
    );
    minuterie.unref();
    socket.once('disconnect', () => clearTimeout(minuterie));
  }

  /** EF-20 / D6d : position du chauffeur, avec accusé de réception (callback socket.io). */
  @SubscribeMessage('position')
  async position(
    @ConnectedSocket() socket: SocketAuthentifie,
    @MessageBody() corps: unknown,
  ): Promise<AccusePosition> {
    const u = socket.data.utilisateur;
    if (u.role !== 'CHAUFFEUR') return { ok: false, raison: 'Réservé au chauffeur' };
    return this.positions.enregistrer(u, corps);
  }
}
