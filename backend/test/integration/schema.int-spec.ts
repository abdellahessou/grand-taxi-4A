import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool, PoolClient } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { importerDossier, lireBbox } from '../../scripts/importer-geojson';

const DATABASE_URL = process.env.DATABASE_URL as string;
const RACINE = path.join(__dirname, '..', '..');

// Codes d'erreur PostgreSQL attendus quand la base refuse une écriture.
const VIOLATION_CHECK = '23514';
const VIOLATION_UNICITE = '23505';

let pool: Pool;

beforeAll(async () => {
  if (!DATABASE_URL) throw new Error("DATABASE_URL manquante pour les tests d'intégration");
  // Les migrations passent par le vrai script (postgrator est un module ESM, lancé par tsx).
  execFileSync(
    process.execPath,
    [path.join(RACINE, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'scripts/migrer.ts'],
    {
      cwd: RACINE,
      env: process.env,
      stdio: 'inherit',
    },
  );
  pool = new Pool({ connectionString: DATABASE_URL });
  await importerDossier(
    pool,
    path.join(RACINE, 'data', 'geojson'),
    lireBbox(process.env.RABAT_BBOX),
  );
});

afterAll(async () => {
  await pool?.end();
});

describe('import GeoJSON', () => {
  it('charge 4 lignes et 20 arrêts (depart, arret, arrivee)', async () => {
    const r = await pool.query<{ lignes: string; arrets: string }>(
      'SELECT (SELECT count(*) FROM ligne) AS lignes, (SELECT count(*) FROM arret) AS arrets',
    );
    expect(Number(r.rows[0].lignes)).toBe(4);
    expect(Number(r.rows[0].arrets)).toBe(20);
  });

  it("reste à 4 lignes et 20 arrêts si on relance l'import", async () => {
    await importerDossier(
      pool,
      path.join(RACINE, 'data', 'geojson'),
      lireBbox(process.env.RABAT_BBOX),
    );
    const r = await pool.query<{ n: string }>('SELECT count(*) AS n FROM arret');
    expect(Number(r.rows[0].n)).toBe(20);
  });

  it('crée Rabat avec le rectangle de RABAT_BBOX comme emprise', async () => {
    const [minLon, minLat, maxLon, maxLat] = lireBbox(process.env.RABAT_BBOX);
    const r = await pool.query<{ xmin: number; ymin: number; xmax: number; ymax: number }>(
      `SELECT ST_XMin(emprise) AS xmin, ST_YMin(emprise) AS ymin,
              ST_XMax(emprise) AS xmax, ST_YMax(emprise) AS ymax
         FROM ville WHERE nom = 'Rabat'`,
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toEqual({ xmin: minLon, ymin: minLat, xmax: maxLon, ymax: maxLat });
  });

  it("calcule longueur_m et une abscisse_m croissante avec l'ordre des arrêts", async () => {
    const r = await pool.query<{ nom: string; longueur_m: number; abscisses: number[] }>(
      `SELECT l.nom, l.longueur_m, array_agg(a.abscisse_m ORDER BY a.ordre) AS abscisses
         FROM ligne l JOIN arret a ON a.ligne_id = l.id
        GROUP BY l.id`,
    );
    for (const l of r.rows) {
      expect(l.longueur_m).toBeGreaterThan(1000);
      expect(l.abscisses[0]).toBe(0);
      expect(l.abscisses[l.abscisses.length - 1]).toBe(l.longueur_m);
      for (let i = 1; i < l.abscisses.length; i++) {
        expect(l.abscisses[i]).toBeGreaterThan(l.abscisses[i - 1]);
      }
    }
  });
});

describe('contraintes du modèle', () => {
  let client: PoolClient;
  let ids: { client: string; chauffeur: string; vehicule: string; ligne: string; service: string };

  // Chaque test travaille dans une transaction annulée à la fin : la base reste propre.
  beforeEach(async () => {
    client = await pool.connect();
    await client.query('BEGIN');
    const u = await client.query<{ id: string }>(
      `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role) VALUES
         ('0600000001', 'x', 'CHAUFFEUR'), ('0600000002', 'x', 'CLIENT') RETURNING id`,
    );
    const ch = await client.query<{ id: string }>(
      `INSERT INTO chauffeur (utilisateur_id, numero_permis) VALUES ($1, 'P-1') RETURNING id`,
      [u.rows[0].id],
    );
    const ville = await client.query<{ id: string }>(`SELECT id FROM ville WHERE nom = 'Rabat'`);
    const t = await client.query<{ id: string }>(
      `INSERT INTO titulaire_agrement (nom) VALUES ('Titulaire test') RETURNING id`,
    );
    const ag = await client.query<{ id: string }>(
      `INSERT INTO agrement (numero, titulaire_id, ville_id, date_fin)
       VALUES ('AG-TEST', $1, $2, '2030-01-01') RETURNING id`,
      [t.rows[0].id, ville.rows[0].id],
    );
    const v = await client.query<{ id: string }>(
      `INSERT INTO vehicule (immatriculation, numero_taxi, agrement_id)
       VALUES ('TEST-1', '214', $1) RETURNING id`,
      [ag.rows[0].id],
    );
    const l = await client.query<{ id: string }>(`SELECT id FROM ligne ORDER BY nom LIMIT 1`);
    const s = await client.query<{ id: string }>(
      `INSERT INTO service_taxi (chauffeur_id, vehicule_id, ligne_id, capacite, places_occupees)
       VALUES ($1, $2, $3, 6, 4) RETURNING id`,
      [ch.rows[0].id, v.rows[0].id, l.rows[0].id],
    );
    ids = {
      client: u.rows[1].id,
      chauffeur: ch.rows[0].id,
      vehicule: v.rows[0].id,
      ligne: l.rows[0].id,
      service: s.rows[0].id,
    };
  });

  afterEach(async () => {
    await client.query('ROLLBACK');
    client.release();
  });

  const erreurDe = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: { code?: string }) => e.code,
    );

  it('refuse la surréservation (places_occupees + places_reservees > capacite)', async () => {
    const code = await erreurDe(
      client.query('UPDATE service_taxi SET places_reservees = 3 WHERE id = $1', [ids.service]),
    );
    expect(code).toBe(VIOLATION_CHECK);
  });

  it('accepte de remplir le taxi exactement (4 + 2 = 6)', async () => {
    await client.query('UPDATE service_taxi SET places_reservees = 2 WHERE id = $1', [ids.service]);
  });

  it('refuse un compteur négatif', async () => {
    const code = await erreurDe(
      client.query('UPDATE service_taxi SET places_occupees = -1 WHERE id = $1', [ids.service]),
    );
    expect(code).toBe(VIOLATION_CHECK);
  });

  it('refuse un second service ouvert pour le même chauffeur', async () => {
    const code = await erreurDe(
      client.query(
        `INSERT INTO service_taxi (chauffeur_id, vehicule_id, ligne_id, capacite)
         VALUES ($1, $2, $3, 6)`,
        [ids.chauffeur, ids.vehicule, ids.ligne],
      ),
    );
    expect(code).toBe(VIOLATION_UNICITE);
  });

  it('accepte un nouveau service une fois le précédent fermé', async () => {
    await client.query('UPDATE service_taxi SET fin = now() WHERE id = $1', [ids.service]);
    await client.query(
      `INSERT INTO service_taxi (chauffeur_id, vehicule_id, ligne_id, capacite) VALUES ($1, $2, $3, 6)`,
      [ids.chauffeur, ids.vehicule, ids.ligne],
    );
  });

  const reserver = (etat = 'DEMANDEE', motif: string | null = null) =>
    client.query(
      `INSERT INTO reservation (client_id, service_id, nb_places, etat, motif_annulation,
                                point_prise_en_charge, point_depose, abscisse_pec_m,
                                abscisse_depose_m, cle_idempotence, expire_le)
       VALUES ($1, $2, 1, $3, $4, ST_SetSRID(ST_MakePoint(-6.8605, 33.983), 4326),
               ST_SetSRID(ST_MakePoint(-6.872, 33.959), 4326), 2000, 6000,
               gen_random_uuid(), now() + interval '30 seconds')`,
      [ids.client, ids.service, etat, motif],
    );

  it('refuse une seconde réservation active pour le même client', async () => {
    await reserver();
    expect(await erreurDe(reserver())).toBe(VIOLATION_UNICITE);
  });

  it('accepte une nouvelle réservation après une annulation', async () => {
    await reserver('ANNULEE', 'CLIENT');
    await reserver();
  });

  // Deux tests séparés : après une erreur, PostgreSQL refuse toute autre requête de la même transaction.
  it('refuse ANNULEE sans motif', async () => {
    expect(await erreurDe(reserver('ANNULEE', null))).toBe(VIOLATION_CHECK);
  });

  it('refuse un motif hors ANNULEE', async () => {
    expect(await erreurDe(reserver('DEMANDEE', 'CLIENT'))).toBe(VIOLATION_CHECK);
  });
});

describe('paramètres', () => {
  it('migration 010 : position_arret_s vaut 15, sous le seuil « non à jour » de 20 s (ENF-04, ENF-05)', async () => {
    const r = await pool.query<{ cle: string; valeur: string }>(
      "SELECT cle, valeur FROM parametre WHERE cle IN ('position_arret_s', 'position_non_a_jour_s') ORDER BY cle",
    );
    expect(r.rows).toEqual([
      { cle: 'position_arret_s', valeur: '15' },
      { cle: 'position_non_a_jour_s', valeur: '20' },
    ]);
  });
});

describe('migration 019 : prévision de la demande (6-E)', () => {
  it('refuse deux prévisions pour la même ligne, le même créneau et la même version', async () => {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const inserer = (version: string) =>
        c.query(
          `INSERT INTO prevision_demande (ligne_id, creneau_debut, demandes_prevues, version_modele)
           SELECT id, '2031-01-01T08:00:00Z', 3, $1 FROM ligne ORDER BY nom LIMIT 1`,
          [version],
        );
      await inserer('test-019-a');
      await inserer('test-019-b');
      await expect(inserer('test-019-a')).rejects.toMatchObject({ code: VIOLATION_UNICITE });
    } finally {
      await c.query('ROLLBACK');
      c.release();
    }
  });

  it('sur une base qui a déjà des doublons : garde la dernière prévision écrite', async () => {
    // La migration est rejouée sur une copie de l'ancienne table, dans un schéma à part.
    const c = await pool.connect();
    const ligne = '00000000-0000-4000-8000-000000000001';
    try {
      await c.query('DROP SCHEMA IF EXISTS essai_019 CASCADE');
      await c.query('CREATE SCHEMA essai_019');
      await c.query('SET search_path TO essai_019');
      await c.query(`CREATE TABLE prevision_demande (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ligne_id uuid NOT NULL,
        creneau_debut timestamptz NOT NULL, passagers_prevus numeric NOT NULL,
        version_modele varchar(40) NOT NULL)`);
      await c.query(
        `INSERT INTO prevision_demande (ligne_id, creneau_debut, passagers_prevus, version_modele)
         VALUES ($1, '2026-12-01T08:00:00Z', 1, 'v1'), ($1, '2026-12-01T08:00:00Z', 2, 'v1'),
                ($1, '2026-12-01T08:00:00Z', 3, 'v1'), ($1, '2026-12-01T09:00:00Z', 4, 'v1'),
                ($1, '2026-12-01T08:00:00Z', 5, 'v2')`,
        [ligne],
      );
      await c.query(
        readFileSync(path.join(RACINE, 'migrations', '019.do.prevision-demande.sql'), 'utf8'),
      );
      const r = await c.query<{ id: string; prevues: number }>(
        'SELECT id, demandes_prevues::float AS prevues FROM prevision_demande ORDER BY id',
      );
      expect(r.rows.map((x) => [Number(x.id), x.prevues])).toEqual([
        [3, 3],
        [4, 4],
        [5, 5],
      ]);
    } finally {
      await c.query('ROLLBACK');
      await c.query('DROP SCHEMA IF EXISTS essai_019 CASCADE');
      await c.query('RESET search_path');
      c.release();
    }
  });
});

describe('migration 020 : propositions du chauffeur (EF-88)', () => {
  const lire = (sens: string) =>
    readFileSync(path.join(RACINE, 'migrations', `020.${sens}.propositions.sql`), 'utf8');

  it('le retour en arrière rend les places bloquées et ne laisse rien', async () => {
    // Aller et retour dans un schéma à part, avec le minimum des tables d'avant 020.
    const c = await pool.connect();
    const places = async () =>
      (await c.query<{ n: number }>('SELECT places_reservees AS n FROM service_taxi')).rows[0].n;
    try {
      await c.query('DROP SCHEMA IF EXISTS essai_020 CASCADE');
      await c.query('CREATE SCHEMA essai_020');
      await c.query('SET search_path TO essai_020, public');
      await c.query(`
        CREATE TABLE utilisateur (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
        CREATE TABLE chauffeur (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
        CREATE TABLE service_taxi (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                                   places_reservees smallint NOT NULL);
        CREATE TABLE reservation (id uuid PRIMARY KEY);
        CREATE TABLE parametre (cle text PRIMARY KEY, valeur text NOT NULL);
        INSERT INTO utilisateur DEFAULT VALUES;
        INSERT INTO chauffeur DEFAULT VALUES;
        INSERT INTO service_taxi (places_reservees) VALUES (5);
        INSERT INTO parametre VALUES ('corridor_m', '300');`);
      await c.query(lire('do'));
      // 3 des 5 places réservées le sont par une proposition sans réponse.
      await c.query(`
        INSERT INTO proposition (service_id, chauffeur_id, client_id, nb_places, abscisse_montee_m,
                                 abscisse_descente_m, position_client, destination_client,
                                 tarif_place_dh, tarif_nuit, expire_le)
        SELECT s.id, ch.id, u.id, 3, 10, 20, ST_SetSRID(ST_MakePoint(-6.85, 33.98), 4326),
               ST_SetSRID(ST_MakePoint(-6.86, 33.97), 4326), 5, false, now()
          FROM service_taxi s, chauffeur ch, utilisateur u`);
      // Les points exacts ne peuvent pas rester dans une proposition fermée.
      await expect(
        c.query(`UPDATE proposition SET etat = 'REFUSEE', close_le = now()`),
      ).rejects.toMatchObject({ constraint: 'proposition_points_effaces' });
      expect(await places()).toBe(5);
      await c.query(lire('undo'));
      expect(await places()).toBe(2);
      const reste = await c.query<{ t: string | null; p: string[] }>(
        `SELECT to_regclass('essai_020.proposition')::text AS t,
                (SELECT array_agg(cle::text) FROM essai_020.parametre) AS p`,
      );
      expect(reste.rows[0]).toEqual({ t: null, p: ['corridor_m'] });
    } finally {
      await c.query('ROLLBACK');
      await c.query('DROP SCHEMA IF EXISTS essai_020 CASCADE');
      await c.query('RESET search_path');
      c.release();
    }
  });
});

describe('GET /sante', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('répond 200 avec PostgreSQL, PostGIS et Redis', async () => {
    const r = await request(app.getHttpServer()).get('/sante').expect(200);
    expect(r.body).toMatchObject({ postgres: 'ok', redis: 'ok' });
    expect(r.body.postgis).toMatch(/^3\./);
  });
});
