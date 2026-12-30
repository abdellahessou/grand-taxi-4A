import { JwtService } from '@nestjs/jwt';
import Redis from 'ioredis';
import { Pool, PoolClient } from 'pg';
import { CLE_ATTENTES, cleAttente } from '../src/propositions/attente.store';
import { abscisses, Coord } from './geometrie';

/*
 * Comptes, véhicules et services du simulateur, créés en SQL comme ceux de charge:preparer
 * (l'inscription par l'API est limitée à 5 requêtes/min, D9a). Les numéros de téléphone ont
 * un préfixe réservé : --nettoyer supprime tout ce qui le porte, sans toucher au reste.
 */

/** Tous les comptes du simulateur (D13d), défini côté API : --nettoyer supprime ce préfixe. */
export { PREFIXE_SIMULATEUR } from '../src/prevision/historique';
/** Mode direct et démo : comptes recréés à chaque lancement. */
export const PREFIXE_DIRECT = '+212699910';
/** Mode historique (EF-48) : défini côté API, qui lit ces comptes pour la prévision (6-E). */
export { PREFIXE_HISTORIQUE } from '../src/prevision/historique';
/** Mesure ENF-03 : comptes à part, supprimés à la fin de chaque mesure. */
export const PREFIXE_MESURE = '+21269992';

/** Numéro de 13 caractères (+212 et 9 chiffres), comme ceux que normalise l'inscription. */
export const telephone = (prefixe: string, i: number) =>
  `${prefixe}${String(i).padStart(13 - prefixe.length, '0')}`;

export type RoleSimule = 'CLIENT' | 'CHAUFFEUR';

/**
 * Jeton d'accès signé comme JetonsService (HS256, charge { sub, role, typ: 'acces' }). Il est
 * renouvelé une minute avant son expiration : une simulation peut durer plus de 15 min.
 */
export class Identite {
  private courant: { valeur: string; expire: number } | null = null;

  constructor(
    readonly id: string,
    readonly role: RoleSimule,
    private readonly jwt: JwtService,
    private readonly dureeS: number,
  ) {}

  async jeton(): Promise<string> {
    if (!this.courant || this.courant.expire - Date.now() < 60_000) {
      const valeur = await this.jwt.signAsync(
        { sub: this.id, role: this.role, typ: 'acces' },
        { expiresIn: this.dureeS },
      );
      this.courant = { valeur, expire: Date.now() + this.dureeS * 1000 };
    }
    return this.courant.valeur;
  }

  /** Après « jeton:expire » ou un refus : le prochain appel signe un jeton neuf. */
  oublier(): void {
    this.courant = null;
  }
}

export function signeur(): { jwt: JwtService; dureeS: number } {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET est nécessaire (voir .env)');
  return {
    jwt: new JwtService({ secret, signOptions: { algorithm: 'HS256' } }),
    dureeS: Number(process.env.JWT_ACCES_DUREE_S ?? 900),
  };
}

export function pool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL est nécessaire (voir .env)');
  return new Pool({ connectionString: url });
}

export async function creerCompte(
  c: PoolClient,
  prefixe: string,
  i: number,
  role: RoleSimule,
): Promise<string> {
  const r = await c.query<{ id: string }>(
    `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role)
     VALUES ($1, 'compte-simule-sans-connexion', $2) RETURNING id`,
    [telephone(prefixe, i), role],
  );
  return r.rows[0].id;
}

export interface TaxiCree {
  utilisateurId: string;
  chauffeurId: string;
  vehiculeId: string;
  serviceId: string | null;
}

/**
 * Chauffeur, agrément et véhicule validés et reliés. Avec ouvrirService, un service ouvert sur
 * la ligne, à la station (a_la_station = true par défaut) et vide.
 */
export async function creerTaxi(
  c: PoolClient,
  prefixe: string,
  i: number,
  ligneId: string,
  ouvrirService: boolean,
): Promise<TaxiCree> {
  const uid = await creerCompte(c, prefixe, i, 'CHAUFFEUR');
  const ch = await c.query<{ id: string }>(
    `INSERT INTO chauffeur (utilisateur_id, numero_permis, statut, note_moyenne)
     VALUES ($1, $2, 'VALIDE', $3) RETURNING id`,
    [uid, `SIM-${prefixe.slice(-2)}-${i}`, (3.5 + (i % 4) * 0.4).toFixed(1)],
  );
  const t = await c.query<{ id: string }>(
    `INSERT INTO titulaire_agrement (nom) VALUES ('Titulaire simulé') RETURNING id`,
  );
  const a = await c.query<{ id: string }>(
    `INSERT INTO agrement (numero, titulaire_id, ville_id, statut, date_fin)
     VALUES ($1, $2, (SELECT ville_id FROM ligne WHERE id = $3), 'VALIDE', '2030-12-31')
     RETURNING id`,
    [`AG-SIM-${prefixe.slice(-2)}-${i}`, t.rows[0].id, ligneId],
  );
  const v = await c.query<{ id: string }>(
    `INSERT INTO vehicule (immatriculation, numero_taxi, capacite, agrement_id, statut)
     VALUES ($1, $2, 6, $3, 'VALIDE') RETURNING id`,
    [`SIM-${prefixe.slice(-2)}-${i}`, String(100 + i), a.rows[0].id],
  );
  await c.query('INSERT INTO chauffeur_vehicule (chauffeur_id, vehicule_id) VALUES ($1, $2)', [
    ch.rows[0].id,
    v.rows[0].id,
  ]);
  let serviceId: string | null = null;
  if (ouvrirService) {
    const s = await c.query<{ id: string }>(
      `INSERT INTO service_taxi (chauffeur_id, vehicule_id, ligne_id, capacite, places_occupees)
       VALUES ($1, $2, $3, 6, 0) RETURNING id`,
      [ch.rows[0].id, v.rows[0].id, ligneId],
    );
    serviceId = s.rows[0].id;
  }
  return { utilisateurId: uid, chauffeurId: ch.rows[0].id, vehiculeId: v.rows[0].id, serviceId };
}

/**
 * Supprime tout ce qui porte le préfixe : réservations (et leurs transitions, évaluations),
 * services, véhicules, agréments, appareils, comptes, puis l'état vivant dans Redis.
 * Renvoie le nombre de comptes supprimés.
 */
export async function nettoyer(p: Pool, prefixe: string): Promise<number> {
  const c = await p.connect();
  let services: string[] = [];
  let reservations: string[] = [];
  let comptes: string[] = [];
  let n = 0;
  try {
    await c.query('BEGIN');
    const u = await c.query<{ id: string }>('SELECT id FROM utilisateur WHERE telephone LIKE $1', [
      `${prefixe}%`,
    ]);
    const ids = u.rows.map((r) => r.id);
    n = ids.length;
    comptes = ids;
    if (n > 0) {
      const ch = await c.query<{ id: string }>(
        'SELECT id FROM chauffeur WHERE utilisateur_id = ANY($1)',
        [ids],
      );
      const chIds = ch.rows.map((r) => r.id);
      const s = await c.query<{ id: string }>(
        'SELECT id FROM service_taxi WHERE chauffeur_id = ANY($1)',
        [chIds],
      );
      services = s.rows.map((r) => r.id);
      const r = await c.query<{ id: string }>(
        'SELECT id FROM reservation WHERE client_id = ANY($1) OR service_id = ANY($2)',
        [ids, services],
      );
      reservations = r.rows.map((x) => x.id);
      await c.query('DELETE FROM evaluation WHERE reservation_id = ANY($1)', [reservations]);
      await c.query('DELETE FROM signalement WHERE reservation_id = ANY($1)', [reservations]);
      // transition_etat (migration 003) et proposition (migration 020) suivent par ON DELETE CASCADE.
      await c.query('DELETE FROM reservation WHERE id = ANY($1)', [reservations]);
      await c.query('DELETE FROM service_taxi WHERE id = ANY($1)', [services]);
      const v = await c.query<{ id: string; agrement_id: string }>(
        `SELECT v.id, v.agrement_id FROM vehicule v
           JOIN chauffeur_vehicule cv ON cv.vehicule_id = v.id WHERE cv.chauffeur_id = ANY($1)`,
        [chIds],
      );
      await c.query('DELETE FROM chauffeur_vehicule WHERE chauffeur_id = ANY($1)', [chIds]);
      await c.query('DELETE FROM chauffeur WHERE id = ANY($1)', [chIds]);
      await c.query('DELETE FROM vehicule WHERE id = ANY($1)', [v.rows.map((x) => x.id)]);
      const ag = await c.query<{ titulaire_id: string }>(
        'DELETE FROM agrement WHERE id = ANY($1) RETURNING titulaire_id',
        [v.rows.map((x) => x.agrement_id)],
      );
      await c.query('DELETE FROM titulaire_agrement WHERE id = ANY($1)', [
        ag.rows.map((x) => x.titulaire_id),
      ]);
      await c.query('DELETE FROM appareil_notification WHERE utilisateur_id = ANY($1)', [ids]);
      await c.query('DELETE FROM utilisateur WHERE id = ANY($1)', [ids]);
    }
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
  await nettoyerRedis(p, services, reservations, comptes);
  return n;
}

/**
 * Clés Redis des services, réservations et attentes supprimés (mêmes noms que EtatTaxiStore et
 * AttenteStore).
 */
async function nettoyerRedis(
  p: Pool,
  services: string[],
  reservations: string[],
  comptes: string[],
): Promise<void> {
  const url = process.env.REDIS_URL;
  if (!url || comptes.length === 0) return;
  const redis = new Redis(url);
  try {
    const lignes = await p.query<{ id: string }>('SELECT id FROM ligne');
    const m = redis.multi();
    for (const id of services) m.del(`taxi:${id}`).zrem('taxis:vus', id);
    for (const l of lignes.rows)
      if (services.length > 0) m.zrem(`taxis:ligne:${l.id}`, ...services);
    for (const id of reservations) m.del(`resa:${id}`).zrem('expirations', id);
    for (const id of comptes) m.del(cleAttente(id)).zrem(CLE_ATTENTES, id);
    await m.exec();
  } finally {
    redis.disconnect();
  }
}

export interface Arret {
  ordre: number;
  nom: string;
  abscisseM: number;
}

export interface LigneSimulee {
  id: string;
  nom: string;
  trace: Coord[];
  cumul: number[];
  longueurM: number;
  arrets: Arret[];
}

/** Tracés des lignes actives (le simulateur avance le long du tracé, comme un GPS). */
export async function chargerLignes(p: Pool): Promise<LigneSimulee[]> {
  const l = await p.query<{ id: string; nom: string; geojson: string }>(
    `SELECT id, nom, ST_AsGeoJSON(trace) AS geojson FROM ligne WHERE active ORDER BY nom`,
  );
  const res: LigneSimulee[] = [];
  for (const x of l.rows) {
    const trace = (JSON.parse(x.geojson) as { coordinates: [number, number][] }).coordinates.map(
      ([lon, lat]) => ({ lon, lat }),
    );
    const cumul = abscisses(trace);
    const a = await p.query<{ ordre: number; nom: string; abscisse_m: number }>(
      'SELECT ordre, nom, abscisse_m FROM arret WHERE ligne_id = $1 ORDER BY ordre',
      [x.id],
    );
    res.push({
      id: x.id,
      nom: x.nom,
      trace,
      cumul,
      longueurM: cumul[cumul.length - 1],
      arrets: a.rows.map((r) => ({ ordre: r.ordre, nom: r.nom, abscisseM: r.abscisse_m })),
    });
  }
  if (res.length === 0) throw new Error('Aucune ligne active : lancer npm run importer:geojson');
  return res;
}

/** Ligne du sens retour (« A → B » ↔ « B → A »), pour enchaîner aller et retour (RM-13). */
export function ligneRetour(lignes: LigneSimulee[], l: LigneSimulee): LigneSimulee | null {
  const [a, b] = l.nom.split(' → ');
  return lignes.find((x) => x.nom === `${b} → ${a}`) ?? null;
}
