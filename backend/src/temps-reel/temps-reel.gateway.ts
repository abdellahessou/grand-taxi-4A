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
import { EtatTaxiStore, versDiffusion } from '../etat-taxi/etat-taxi.store';
import { DiffusionService, salleSuivi, salleUtilisateur } from './diffusion.service';
import { AccusePosition, PositionsService } from './positions.service';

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
   * Chaque connexion rejoint la salle de son utilisateur. Un client dont la réservation est
   * ACCEPTEE ou EN_APPROCHE rejoint aussi la salle du taxi : c'est le cas d'une reconnexion
   * après une coupure, où il reçoit tout de suite la dernière position connue.
   */
  async handleConnection(socket: SocketAuthentifie): Promise<void> {
    const u = socket.data.utilisateur;
    this.programmerExpiration(socket);
    await socket.join(salleUtilisateur(u.id));
    if (u.role !== 'CLIENT') return;
    try {
      const r = await this.db.query<{ service_id: string }>(
        `SELECT service_id FROM reservation
          WHERE client_id = $1 AND etat IN ('ACCEPTEE', 'EN_APPROCHE')`,
        [u.id],
      );
      if (r.rows.length === 0) return;
      const serviceId = r.rows[0].service_id;
      await socket.join(salleSuivi(serviceId));
      const taxi = await this.etatTaxi.lire(serviceId);
      if (taxi) socket.emit('taxi:position', versDiffusion(taxi));
    } catch (err) {
      this.logger.error(`Connexion du client ${u.id} : ${(err as Error).message}`);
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
