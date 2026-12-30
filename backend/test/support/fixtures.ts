import { randomInt } from 'node:crypto';
import { Pool } from 'pg';
import Redis from 'ioredis';
import { JetonsService } from '../../src/auth/jetons.service';
import { Role } from '../../src/auth/types';

/*
 * Données de test créées directement en SQL (plus rapide que l'inscription par l'API, qui
 * est limitée à 5 requêtes/min par D9a). Les jetons d'accès viennent du vrai JetonsService.
 */

export interface Compte {
  id: string;
  jeton: string;
}

export interface Taxi {
  chauffeur: Compte;
  chauffeurId: string;
  vehiculeId: string;
  agrementId: string;
  titulaireId: string;
  serviceId: string;
  ligneId: string;
}

export interface Points {
  pec: { lon: number; lat: number };
  depose: { lon: number; lat: number };
}

const suffixe = (n: number) => String(randomInt(0, 10 ** n)).padStart(n, '0');

export class Fixtures {
  private readonly utilisateurs: string[] = [];
  private readonly taxis: Taxi[] = [];

  constructor(
    private readonly pool: Pool,
    private readonly jetons: JetonsService,
  ) {}

  async compte(role: Role): Promise<Compte> {
    const r = await this.pool.query<{ id: string }>(
      `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role)
       VALUES ($1, 'non-utilise-en-test', $2) RETURNING id`,
      [`+2126${suffixe(8)}`, role],
    );
    const id = r.rows[0].id;
    this.utilisateurs.push(id);
    const j = await this.jetons.emettre({ id, role });
    return { id, jeton: j.acces };
  }

  async clients(n: number): Promise<Compte[]> {
    const liste: Compte[] = [];
    for (let i = 0; i < n; i++) liste.push(await this.compte('CLIENT'));
    return liste;
  }

  async ligneId(nom: string): Promise<string> {
    const r = await this.pool.query<{ id: string }>('SELECT id FROM ligne WHERE nom = $1', [nom]);
    if (r.rows.length === 0) throw new Error(`Ligne absente de la base de test : ${nom}`);
    return r.rows[0].id;
  }

  /** Prise en charge à l'arrêt 2 et dépose à l'arrêt 4 de la ligne : deux points sur le tracé. */
  async points(ligneId: string): Promise<Points> {
    const r = await this.pool.query<{ ordre: number; lon: number; lat: number }>(
      `SELECT ordre, ST_X(position) AS lon, ST_Y(position) AS lat
         FROM arret WHERE ligne_id = $1 AND ordre IN (2, 4) ORDER BY ordre`,
      [ligneId],
    );
    return {
      pec: { lon: r.rows[0].lon, lat: r.rows[0].lat },
      depose: { lon: r.rows[1].lon, lat: r.rows[1].lat },
    };
  }

  /**
   * Chauffeur, agrément et véhicule validés, reliés, avec un service ouvert sur la ligne. Par
   * défaut le taxi a quitté la station : une réservation loin de la station serait refusée
   * (RM-11). Les tests de la station demandent aLaStation = true, comme à l'ouverture d'un service.
   */
  async taxi(nomLigne: string, occupees = 0, capacite = 6, aLaStation = false): Promise<Taxi> {
    const ligneId = await this.ligneId(nomLigne);
    const chauffeur = await this.compte('CHAUFFEUR');
    const ch = await this.pool.query<{ id: string }>(
      `INSERT INTO chauffeur (utilisateur_id, numero_permis, statut) VALUES ($1, $2, 'VALIDE') RETURNING id`,
      [chauffeur.id, `P-${suffixe(6)}`],
    );
    const t = await this.pool.query<{ id: string }>(
      `INSERT INTO titulaire_agrement (nom) VALUES ('Titulaire test') RETURNING id`,
    );
    const a = await this.pool.query<{ id: string }>(
      `INSERT INTO agrement (numero, titulaire_id, ville_id, statut, date_fin)
       VALUES ($1, $2, (SELECT ville_id FROM ligne WHERE id = $3), 'VALIDE', '2030-12-31')
       RETURNING id`,
      [`AG-TEST-${suffixe(12)}`, t.rows[0].id, ligneId],
    );
    const v = await this.pool.query<{ id: string }>(
      `INSERT INTO vehicule (immatriculation, numero_taxi, capacite, agrement_id, statut)
       VALUES ($1, '999', $2, $3, 'VALIDE') RETURNING id`,
      [`T-${suffixe(8)}`, capacite, a.rows[0].id],
    );
    await this.pool.query(
      'INSERT INTO chauffeur_vehicule (chauffeur_id, vehicule_id) VALUES ($1, $2)',
      [ch.rows[0].id, v.rows[0].id],
    );
    const s = await this.pool.query<{ id: string }>(
      `INSERT INTO service_taxi (chauffeur_id, vehicule_id, ligne_id, capacite, places_occupees,
                                 a_la_station)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [ch.rows[0].id, v.rows[0].id, ligneId, capacite, occupees, aLaStation],
    );
    const taxi: Taxi = {
      chauffeur,
      chauffeurId: ch.rows[0].id,
      vehiculeId: v.rows[0].id,
      agrementId: a.rows[0].id,
      titulaireId: t.rows[0].id,
      serviceId: s.rows[0].id,
      ligneId,
    };
    this.taxis.push(taxi);
    return taxi;
  }

  /** Positionne la note du chauffeur (critère secondaire du classement, D8d). */
  async noter(taxi: Taxi, note: number | null): Promise<void> {
    await this.pool.query('UPDATE chauffeur SET note_moyenne = $2 WHERE id = $1', [
      taxi.chauffeurId,
      note,
    ]);
  }

  async compteurs(serviceId: string) {
    const r = await this.pool.query<{
      capacite: number;
      places_occupees: number;
      places_reservees: number;
    }>('SELECT capacite, places_occupees, places_reservees FROM service_taxi WHERE id = $1', [
      serviceId,
    ]);
    return r.rows[0];
  }

  /**
   * Supprime tout ce qui a été créé, y compris les clés Redis (échéances, état des taxis,
   * attente) et les refresh tokens.
   */
  async nettoyer(redis: Redis): Promise<void> {
    const services = this.taxis.map((t) => t.serviceId);
    // 5B : évaluations et signalements (A1, A2) référencent la réservation.
    const filtre = `SELECT id FROM reservation WHERE service_id = ANY($1) OR client_id = ANY($2)`;
    await this.pool.query(`DELETE FROM evaluation WHERE reservation_id IN (${filtre})`, [
      services,
      this.utilisateurs,
    ]);
    await this.pool.query(`DELETE FROM signalement WHERE reservation_id IN (${filtre})`, [
      services,
      this.utilisateurs,
    ]);
    const res = await this.pool.query<{ id: string }>(
      `DELETE FROM reservation WHERE service_id = ANY($1) OR client_id = ANY($2) RETURNING id`,
      [services, this.utilisateurs],
    );
    if (res.rows.length > 0) {
      await redis.zrem('expirations', ...res.rows.map((r) => r.id));
      await redis.del(...res.rows.map((r) => `resa:${r.id}`));
    }
    // 4D : état vivant des taxis (hash, index de surveillance, index géographique de chaque
    // ligne, car un test peut avoir changé la ligne du service).
    if (services.length > 0) {
      await redis.del(...services.map((id) => `taxi:${id}`));
      await redis.zrem('taxis:vus', ...services);
      const lignes = await this.pool.query<{ id: string }>('SELECT id FROM ligne');
      for (const l of lignes.rows) await redis.zrem(`taxis:ligne:${l.id}`, ...services);
    }
    await this.pool.query('DELETE FROM service_taxi WHERE id = ANY($1)', [services]);
    await this.pool.query('DELETE FROM chauffeur_vehicule WHERE chauffeur_id = ANY($1)', [
      this.taxis.map((t) => t.chauffeurId),
    ]);
    await this.pool.query('DELETE FROM chauffeur WHERE id = ANY($1)', [
      this.taxis.map((t) => t.chauffeurId),
    ]);
    await this.pool.query('DELETE FROM vehicule WHERE id = ANY($1)', [
      this.taxis.map((t) => t.vehiculeId),
    ]);
    await this.pool.query('DELETE FROM agrement WHERE id = ANY($1)', [
      this.taxis.map((t) => t.agrementId),
    ]);
    await this.pool.query('DELETE FROM titulaire_agrement WHERE id = ANY($1)', [
      this.taxis.map((t) => t.titulaireId),
    ]);
    await this.pool.query('DELETE FROM appareil_notification WHERE utilisateur_id = ANY($1)', [
      this.utilisateurs,
    ]);
    for (const id of this.utilisateurs) await this.jetons.revoquerTout(id);
    await this.pool.query('DELETE FROM utilisateur WHERE id = ANY($1)', [this.utilisateurs]);
  }
}
