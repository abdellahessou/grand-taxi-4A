import { Inject, Injectable, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { PoolClient } from 'pg';
import { Observable, Subject } from 'rxjs';
import { DatabaseService } from '../database/database.module';
import { REDIS } from '../redis/redis.module';
import { AttenteStore } from './attente.store';

export type EtatProposition = 'EN_ATTENTE' | 'ACCEPTEE' | 'REFUSEE' | 'EXPIREE' | 'ANNULEE';
/** États de sortie qui rendent les places. ACCEPTEE les laisse à la réservation. */
export type EtatRendu = 'REFUSEE' | 'EXPIREE' | 'ANNULEE';

/** Publié après chaque COMMIT qui crée ou ferme une proposition. */
export interface EvenementProposition {
  propositionId: string;
  etat: EtatProposition;
}

/** ZSET Redis des échéances des propositions : membre = id, score = expire_le en ms. */
export const CLE_EXPIRATIONS_PROPOSITIONS = 'expirations:propositions';

/**
 * RM-29 : fermeture d'une proposition et retour de ses places, une seule fois. Séparé de
 * PropositionsService parce que la fin de service, le changement de ligne, la suspension et la
 * suppression d'un compte en ont besoin sans rien connaître des réservations.
 *
 * Même ordre de verrous que les réservations (D1c) : le service, puis la proposition. Une
 * transaction ne verrouille jamais deux taxis.
 */
@Injectable()
export class ClotureService {
  private readonly sujet = new Subject<EvenementProposition>();
  /** Flux des créations et des fermetures, écouté par le temps réel et les notifications. */
  readonly evenements$: Observable<EvenementProposition> = this.sujet.asObservable();

  constructor(
    private readonly db: DatabaseService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly attentes: AttenteStore,
  ) {}

  /**
   * Ferme une proposition encore en attente et rend ses places dans la même transaction. Le
   * verrou du service doit déjà être tenu. false : elle était déjà fermée, rien n'est changé.
   * C'est cette condition « etat = 'EN_ATTENTE' » qui garantit que les places ne sont rendues
   * qu'une fois, même si une réponse et l'expiration arrivent ensemble.
   */
  async rendre(c: PoolClient, id: string, etat: EtatRendu): Promise<boolean> {
    const r = await c.query<{ service_id: string; nb_places: number }>(
      `UPDATE proposition
          SET etat = $2::etat_proposition, close_le = now(),
              position_client = NULL, destination_client = NULL
        WHERE id = $1 AND etat = 'EN_ATTENTE' RETURNING service_id, nb_places`,
      [id, etat],
    );
    if (r.rows.length === 0) return false;
    await c.query(
      'UPDATE service_taxi SET places_reservees = places_reservees - $2 WHERE id = $1',
      [r.rows[0].service_id, r.rows[0].nb_places],
    );
    return true;
  }

  /**
   * Fin de service, changement de ligne : à appeler dans la transaction qui tient déjà le verrou
   * du service. Les identifiants rendus se passent à annoncer() après le COMMIT.
   */
  async annulerDuService(c: PoolClient, serviceId: string): Promise<string[]> {
    const r = await c.query<{ id: string }>(
      `SELECT id FROM proposition WHERE service_id = $1 AND etat = 'EN_ATTENTE'`,
      [serviceId],
    );
    const faites: string[] = [];
    for (const { id } of r.rows) if (await this.rendre(c, id, 'ANNULEE')) faites.push(id);
    return faites;
  }

  /** Ferme une proposition dans sa propre transaction. */
  async annuler(id: string): Promise<boolean> {
    const faite = await this.db.transaction(async (c) => {
      const p = await c.query<{ service_id: string }>(
        'SELECT service_id FROM proposition WHERE id = $1',
        [id],
      );
      if (p.rows.length === 0) return false;
      await c.query('SELECT id FROM service_taxi WHERE id = $1 FOR UPDATE', [p.rows[0].service_id]);
      return this.rendre(c, id, 'ANNULEE');
    });
    if (faite) await this.annoncer([id], 'ANNULEE');
    return faite;
  }

  /** Le client a réservé un autre taxi, a arrêté de chercher, ou son compte est fermé. */
  async annulerDuClient(clientId: string): Promise<void> {
    await this.annulerToutes(
      `SELECT id FROM proposition WHERE client_id = $1 AND etat = 'EN_ATTENTE'`,
      clientId,
    );
  }

  /**
   * Compte supprimé ou suspendu, client ou chauffeur : l'attente disparaît, la proposition en
   * attente est annulée et ses places sont rendues. Appelé après le COMMIT de la suspension : une
   * proposition créée au même moment lit le compte sous verrou (PropositionsService.proposer).
   */
  async fermerCompte(utilisateurId: string): Promise<void> {
    await this.attentes.retirer(utilisateurId);
    await this.annulerToutes(
      `SELECT p.id FROM proposition p JOIN chauffeur ch ON ch.id = p.chauffeur_id
        WHERE p.etat = 'EN_ATTENTE' AND (p.client_id = $1 OR ch.utilisateur_id = $1)`,
      utilisateurId,
    );
  }

  /** À appeler après le COMMIT : retire les échéances et prévient le client et le chauffeur. */
  async annoncer(ids: string[], etat: EtatProposition): Promise<void> {
    if (ids.length === 0) return;
    if (etat !== 'EN_ATTENTE') await this.redis.zrem(CLE_EXPIRATIONS_PROPOSITIONS, ...ids);
    for (const propositionId of ids) this.sujet.next({ propositionId, etat });
  }

  private async annulerToutes(sql: string, parametre: string): Promise<void> {
    const r = await this.db.query<{ id: string }>(sql, [parametre]);
    for (const { id } of r.rows) await this.annuler(id);
  }
}

@Module({
  providers: [AttenteStore, ClotureService],
  exports: [AttenteStore, ClotureService],
})
export class ClotureModule {}
