import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { Pool } from 'pg';
import { creneauxEntre, JOUR_MS } from '../../src/prevision/creneaux';
import { lireHistorique } from '../../src/prevision/historique';
import {
  VERSION_MODELE,
  VERSION_REFERENCE_JOUR,
  VERSION_REFERENCE_TYPE,
} from '../../src/prevision/versions';
import { prevoirDemande } from '../../scripts/prevoir-demande';
import {
  creerCompte,
  creerTaxi,
  nettoyer,
  PREFIXE_HISTORIQUE,
  PREFIXE_MESURE,
} from '../../simulateur/comptes';
import { genererHistorique } from '../../simulateur/historique';
import { DEFAUTS } from '../../simulateur/options';

/* Script de prévision (6-E, EF-45) sur la base de test : historique, relance, erreurs. */

const RACINE = path.join(__dirname, '..', '..');
const VERSIONS = [VERSION_MODELE, VERSION_REFERENCE_JOUR, VERSION_REFERENCE_TYPE];
/** 4 lignes × 20 heures × 14 jours (semaine de test et semaine suivante). */
const PAR_VERSION = 4 * 20 * 14;

let pool: Pool;

const generer = (jours: number) =>
  genererHistorique(pool, { ...DEFAUTS, mode: 'historique', debut: '2026-09-21', jours });

const compter = async () => {
  const r = await pool.query<{ version: string; n: number }>(
    `SELECT version_modele AS version, count(*)::int AS n FROM prevision_demande
      WHERE version_modele = ANY($1) GROUP BY 1`,
    [VERSIONS],
  );
  return Object.fromEntries(r.rows.map((x) => [x.version, x.n]));
};

const lancer = () =>
  spawnSync(
    process.execPath,
    [path.join(RACINE, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/prevoir-demande.ts'],
    { cwd: RACINE, env: process.env, encoding: 'utf8' },
  );

beforeAll(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  await nettoyer(pool, PREFIXE_HISTORIQUE);
  await pool.query('DELETE FROM prevision_demande WHERE version_modele = ANY($1)', [VERSIONS]);
});

afterAll(async () => {
  await nettoyer(pool, PREFIXE_MESURE);
  await nettoyer(pool, PREFIXE_HISTORIQUE);
  await pool.query('DELETE FROM prevision_demande WHERE version_modele = ANY($1)', [VERSIONS]);
  await pool.end();
});

describe('sans historique', () => {
  it('message avec la commande à lancer, code de sortie 1, prévisions existantes gardées', async () => {
    await pool.query(
      `INSERT INTO prevision_demande (ligne_id, creneau_debut, demandes_prevues, version_modele)
       SELECT id, '2026-12-01T08:00:00Z', 3, $1 FROM ligne ORDER BY nom LIMIT 1`,
      [VERSION_MODELE],
    );
    const r = lancer();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('npm run simulateur -- --historique');
    expect(await compter()).toEqual({ [VERSION_MODELE]: 1 });
  });

  it('historique de moins de 14 jours : refusé, rien n’est effacé', async () => {
    await generer(8);
    await expect(prevoirDemande(pool)).rejects.toThrow('Historique trop court (8 jours');
    expect(await compter()).toEqual({ [VERSION_MODELE]: 1 });
  });
});

describe('avec 21 jours d’historique', () => {
  beforeAll(() => generer(21));

  it('lit 20 créneaux par jour, sauf 00 h du premier jour, et toutes les demandes générées', async () => {
    const h = (await lireHistorique(pool, PREFIXE_HISTORIQUE))!;
    expect(h.observations).toHaveLength(4 * (20 * 21 - 1));
    expect(h.observations.some((o) => o.demandes === 0)).toBe(true);
    expect(new Date(h.finMs).toISOString()).toBe('2026-10-12T00:00:00.000Z');
    // Toutes les issues comptent ; seule l'heure du 12/10 à 00 h est écartée.
    const r = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM reservation r JOIN utilisateur u ON u.id = r.client_id
        WHERE u.telephone LIKE $1 AND r.demandee_le < '2026-10-12T00:00:00Z'`,
      [`${PREFIXE_HISTORIQUE}%`],
    );
    expect(h.observations.reduce((s, o) => s + o.demandes, 0)).toBe(r.rows[0].n);
  });

  it('ignore les comptes hors du préfixe', async () => {
    const avant = await lireHistorique(pool, PREFIXE_HISTORIQUE);
    const c = await pool.connect();
    let clientId: string;
    let serviceId: string | null;
    try {
      const taxi = await creerTaxi(c, PREFIXE_MESURE, 0, avant!.lignes[0].id, true);
      serviceId = taxi.serviceId;
      clientId = await creerCompte(c, PREFIXE_MESURE, 1, 'CLIENT');
    } finally {
      c.release();
    }
    await pool.query(
      `INSERT INTO reservation (client_id, service_id, nb_places, etat, point_prise_en_charge,
                                point_depose, abscisse_pec_m, abscisse_depose_m, cle_idempotence,
                                demandee_le, expire_le, terminee_le)
       SELECT $1, s.id, 1, 'TERMINEE', ST_StartPoint(l.trace), ST_EndPoint(l.trace), 0,
              l.longueur_m::int, gen_random_uuid(), '2026-10-01T10:10:00Z',
              '2026-10-01T10:10:30Z', '2026-10-01T10:40:00Z'
         FROM service_taxi s JOIN ligne l ON l.id = s.ligne_id WHERE s.id = $2`,
      [clientId, serviceId],
    );
    expect(await lireHistorique(pool, PREFIXE_HISTORIQUE)).toEqual(avant);
  });

  it('lancé deux fois : mêmes prévisions, aucun doublon', async () => {
    const premier = await prevoirDemande(pool);
    const attendu = Object.fromEntries(VERSIONS.map((v) => [v, PAR_VERSION]));
    expect(premier.ecrites).toEqual(attendu);
    expect(await compter()).toEqual(attendu);

    const r = lancer();
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(await compter()).toEqual(attendu);
  });

  it('écrit la semaine de test et la semaine suivante, valeurs finies et positives', async () => {
    const r = await pool.query<{ debut: Date; prevues: number }>(
      `SELECT DISTINCT creneau_debut AS debut, min(demandes_prevues)::float AS prevues
         FROM prevision_demande WHERE version_modele = $1 GROUP BY 1 ORDER BY 1`,
      [VERSION_MODELE],
    );
    const debut = Date.parse('2026-10-05T00:00:00Z');
    expect(r.rows.map((x) => x.debut.getTime())).toEqual(
      creneauxEntre(['x'], debut, debut + 14 * JOUR_MS).map((c) => c.debutMs),
    );
    expect(r.rows.every((x) => Number.isFinite(x.prevues) && x.prevues >= 0)).toBe(true);
  });

  it('un échec d’écriture annule tout : les anciennes prévisions restent', async () => {
    await pool.query(`ALTER TABLE prevision_demande ADD CONSTRAINT essai_6e
                        CHECK (version_modele <> '${VERSION_REFERENCE_TYPE}') NOT VALID`);
    try {
      await expect(prevoirDemande(pool)).rejects.toMatchObject({ code: '23514' });
    } finally {
      await pool.query('ALTER TABLE prevision_demande DROP CONSTRAINT essai_6e');
    }
    expect(await compter()).toEqual(Object.fromEntries(VERSIONS.map((v) => [v, PAR_VERSION])));
  });
});
