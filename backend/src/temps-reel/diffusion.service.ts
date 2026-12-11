import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import type { Server } from 'socket.io';
import { REDIS } from '../redis/redis.module';

/** Salle de chaque utilisateur connecté : toutes ses connexions (téléphone, onglet) la rejoignent. */
export const salleUtilisateur = (utilisateurId: string) => `utilisateur:${utilisateurId}`;
/** D3d : salle des clients qui suivent un taxi (réservation ACCEPTEE ou EN_APPROCHE). */
export const salleSuivi = (serviceId: string) => `suivi:${serviceId}`;

/** Canal des positions (D2d), un par service de taxi. */
export const MOTIF_POSITIONS = 'taxi:*:position';
/** Canal des autres messages à diffuser sur toutes les instances de l'API. */
export const CANAL_DIFFUSION = 'ws:diffusion';

type Message =
  | { type: 'emit'; salle: string; evenement: string; donnees: unknown }
  | { type: 'rejoindre' | 'quitter'; source: string; salle: string };

/**
 * D2d : plusieurs instances de l'API tournent derrière le même Redis. Un client peut être
 * connecté à l'instance B alors que la position ou la transition arrive sur l'instance A.
 * Chaque message passe donc par Redis pub/sub, et chaque instance l'applique à ses propres
 * connexions (une instance sans la connexion visée ne fait rien). C'est ce que ferait
 * @socket.io/redis-adapter, réduit aux trois opérations dont on a besoin, sans dépendance.
 */
@Injectable()
export class DiffusionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DiffusionService.name);
  private abonne: Redis | null = null;
  private serveur: Server | null = null;

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Une connexion en mode abonné ne peut plus rien faire d'autre : il en faut une à part. */
  async onModuleInit(): Promise<void> {
    this.abonne = this.redis.duplicate();
    this.abonne.on('pmessage', (_motif: string, canal: string, message: string) =>
      this.surPosition(canal, message),
    );
    this.abonne.on('message', (_canal: string, message: string) => this.surMessage(message));
    await this.abonne.psubscribe(MOTIF_POSITIONS);
    await this.abonne.subscribe(CANAL_DIFFUSION);
  }

  async onModuleDestroy(): Promise<void> {
    await this.abonne?.quit();
    this.abonne = null;
  }

  /** Appelé par la passerelle quand le serveur socket.io est prêt. */
  attacher(serveur: Server): void {
    this.serveur = serveur;
  }

  async emettre(salle: string, evenement: string, donnees: unknown): Promise<void> {
    await this.publier({ type: 'emit', salle, evenement, donnees });
  }

  /** Les connexions de la salle source rejoignent la salle cible, sur toutes les instances. */
  async rejoindre(source: string, salle: string): Promise<void> {
    await this.publier({ type: 'rejoindre', source, salle });
  }

  async quitter(source: string, salle: string): Promise<void> {
    await this.publier({ type: 'quitter', source, salle });
  }

  private async publier(m: Message): Promise<void> {
    await this.redis.publish(CANAL_DIFFUSION, JSON.stringify(m));
  }

  /** taxi:{serviceId}:position → salle suivi:{serviceId}, événement « taxi:position ». */
  private surPosition(canal: string, message: string): void {
    if (!this.serveur) return;
    const serviceId = canal.slice('taxi:'.length, -':position'.length);
    try {
      this.serveur.to(salleSuivi(serviceId)).emit('taxi:position', JSON.parse(message));
    } catch (err) {
      this.logger.warn(`Position illisible sur ${canal} : ${(err as Error).message}`);
    }
  }

  private surMessage(brut: string): void {
    if (!this.serveur) return;
    let m: Message;
    try {
      m = JSON.parse(brut) as Message;
    } catch {
      this.logger.warn('Message de diffusion illisible ignoré');
      return;
    }
    if (m.type === 'emit') this.serveur.to(m.salle).emit(m.evenement, m.donnees);
    else if (m.type === 'rejoindre') this.serveur.in(m.source).socketsJoin(m.salle);
    else if (m.type === 'quitter') this.serveur.in(m.source).socketsLeave(m.salle);
  }
}
