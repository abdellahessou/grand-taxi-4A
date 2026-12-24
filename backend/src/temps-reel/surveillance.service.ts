import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';
import { DatabaseService } from '../database/database.module';
import { CLE_TAXIS_VUS, cleLigne, cleTaxi } from '../etat-taxi/etat-taxi.store';
import { NotificationsService } from '../notifications/notifications.service';
import { ParametresService } from '../parametres/parametres.service';
import { REDIS } from '../redis/redis.module';
import { ReservationsService } from '../reservations/reservations.service';
import { DiffusionService, salleSuivi } from './diffusion.service';
import { actionsSurveillance } from './regles';

export const INTERVALLE_SURVEILLANCE_MS = 5_000;

export interface BilanSurveillance {
  nonAJour: number;
  avertis: number;
  retires: number;
  annulees: number;
}

/**
 * D11d / ENF-05, séquence 07 « perte de réseau du chauffeur ». Toutes les 5 s, cherche dans
 * taxis:vus les taxis sans position depuis position_non_a_jour_s (index trié par last_seen :
 * pas de parcours de tous les taxis), puis selon l'âge :
 *   ≥ 20 s  position « non à jour » : taxi grisé chez le client ;
 *   ≥ 60 s  avertissement (client par WebSocket, chauffeur par notification push) et retrait
 *           de l'index géographique : le taxi n'est plus proposé ;
 *   ≥ 180 s annulation SYSTEME des réservations ACCEPTEE et EN_APPROCHE (pas A_BORD :
 *           le client est déjà dans le taxi).
 * Chaque étape n'a lieu qu'une fois : HSETNX sur un drapeau du hash, effacé à la position
 * suivante. Plusieurs instances peuvent donc surveiller en même temps sans doublon.
 * recuLe : heure de réception de la dernière position, pour que l'app ignore un avertissement
 * arrivé après une position plus récente.
 */
@Injectable()
export class SurveillanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SurveillanceService.name);
  private minuteur: NodeJS.Timeout | null = null;
  private enCours = false;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly db: DatabaseService,
    private readonly parametres: ParametresService,
    private readonly reservations: ReservationsService,
    private readonly diffusion: DiffusionService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    // unref : le minuteur seul ne garde pas Node en vie (arrêt propre, tests Jest).
    this.minuteur = setInterval(() => void this.tour(), INTERVALLE_SURVEILLANCE_MS);
    this.minuteur.unref();
  }

  onModuleDestroy(): void {
    if (this.minuteur) clearInterval(this.minuteur);
    this.minuteur = null;
  }

  private async tour(): Promise<void> {
    if (this.enCours) return; // un tour lent ne se superpose pas au suivant
    this.enCours = true;
    try {
      await this.verifier();
    } catch (err) {
      this.logger.error(`Surveillance en échec : ${(err as Error).message}`);
    } finally {
      this.enCours = false;
    }
  }

  /** Un tour de surveillance ; public pour les tests, qui l'appellent sans attendre 5 s. */
  async verifier(maintenant = Date.now()): Promise<BilanSurveillance> {
    const bilan: BilanSurveillance = { nonAJour: 0, avertis: 0, retires: 0, annulees: 0 };
    const s = await this.parametres.seuils();
    const ids = await this.redis.zrangebyscore(
      CLE_TAXIS_VUS,
      '-inf',
      maintenant - s.position_non_a_jour_s * 1000,
    );
    for (const serviceId of ids) {
      const cle = cleTaxi(serviceId);
      const [lastSeen, ligneId, nonAJour, averti, retire] = await this.redis.hmget(
        cle,
        'last_seen',
        'ligne_id',
        'non_a_jour',
        'averti',
        'retire',
      );
      if (lastSeen === null || ligneId === null) {
        // Hash expiré (5 min) ou retiré : plus rien à surveiller.
        await this.redis.zrem(CLE_TAXIS_VUS, serviceId);
        continue;
      }
      // L'âge est relu dans le hash : une position arrivée depuis le ZRANGEBYSCORE compte.
      const ageS = (maintenant - Number(lastSeen)) / 1000;
      const deja = { nonAJour: nonAJour === '1', averti: averti === '1', retire: retire === '1' };
      const a = actionsSurveillance(ageS, deja, s);
      // Les drapeaux lus évitent des écritures inutiles ; HSETNX tranche entre deux instances.

      if (a.marquerNonAJour && (await this.redis.hsetnx(cle, 'non_a_jour', 1)) === 1) {
        await this.redis.hset(cle, 'etat_position', 'non_a_jour');
        await this.diffusion.emettre(salleSuivi(serviceId), 'taxi:non-a-jour', {
          serviceId,
          depuisS: Math.floor(ageS),
          recuLe: Number(lastSeen),
        });
        bilan.nonAJour++;
      }
      if (a.avertir && (await this.redis.hsetnx(cle, 'averti', 1)) === 1) {
        await this.avertir(serviceId, Math.floor(ageS), Number(lastSeen));
        bilan.avertis++;
      }
      if (a.retirer && (await this.redis.hsetnx(cle, 'retire', 1)) === 1) {
        await this.redis.zrem(cleLigne(ligneId), serviceId);
        bilan.retires++;
      }
      if (a.annuler) {
        bilan.annulees += await this.annuler(serviceId);
        // Plus rien à faire pour ce taxi jusqu'à sa prochaine position, qui le remet dans l'index.
        await this.redis.zrem(CLE_TAXIS_VUS, serviceId);
      }
    }
    return bilan;
  }

  private async avertir(serviceId: string, depuisS: number, recuLe: number): Promise<void> {
    await this.diffusion.emettre(salleSuivi(serviceId), 'taxi:position-indisponible', {
      serviceId,
      depuisS,
      recuLe,
    });
    const r = await this.db.query<{ uid: string }>(
      `SELECT ch.utilisateur_id AS uid FROM service_taxi s
         JOIN chauffeur ch ON ch.id = s.chauffeur_id WHERE s.id = $1`,
      [serviceId],
    );
    if (r.rows.length === 0) return;
    // Le WebSocket du chauffeur est justement coupé : seule une notification push peut l'atteindre.
    await this.notifications.envoyer(r.rows[0].uid, {
      titre: 'Position non reçue',
      corps: 'Vérifiez le GPS et la connexion : vos courses seront annulées sans position',
      donnees: { serviceId },
    });
  }

  /** Séquence 07 : ANNULEE avec motif SYSTEME, places libérées, client et chauffeur prévenus. */
  private async annuler(serviceId: string): Promise<number> {
    const r = await this.db.query<{ id: string }>(
      `SELECT id FROM reservation WHERE service_id = $1 AND etat IN ('ACCEPTEE', 'EN_APPROCHE')`,
      [serviceId],
    );
    let n = 0;
    for (const { id } of r.rows) {
      try {
        await this.reservations.appliquerSysteme(id, 'annulerSysteme');
        n++;
      } catch (err) {
        // Changée entre-temps (prise en charge, annulation, autre instance) : rien à faire.
        if (err instanceof ConflictException || err instanceof NotFoundException) continue;
        throw err;
      }
    }
    return n;
  }
}
