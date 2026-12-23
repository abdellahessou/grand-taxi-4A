import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { ParametresService } from '../../src/parametres/parametres.service';
import { analyserGeojson, enregistrerLigne } from '../../src/lignes/geojson';
import { REDIS } from '../../src/redis/redis.module';
import { Compte, Fixtures, Taxi } from '../support/fixtures';

/*
 * Partie 6-B contre PostgreSQL et Redis réels : tarifs de jour et de nuit avec historique
 * (EF-72), prix figé dans la réservation (migration 017, D1, D2, HR-18), renommages,
 * désactivation refusée avec un service ouvert (verrou FOR UPDATE / FOR SHARE, rejoué 5 fois),
 * suppression d'une ligne jamais utilisée, garde du réimport (P1) et export GeoJSON (P2).
 *
 * Les tests qui modifient une ligne travaillent sur des copies (« Test 6-B … ») importées par
 * l'API à partir de l'export d'une vraie ligne, puis supprimées : les 4 lignes de la base de
 * test, dont dépendent les autres suites, ne changent pas.
 */

const SOURCE = 'Agdal → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let admin: Compte;
let support: Compte;
let exportSource: { features: { properties: Record<string, unknown> }[] };
const copies: string[] = [];
const servicesHorsFixtures: string[] = [];
let nuitAvant: { cle: string; valeur: string }[];

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });

/** Importe une copie de la ligne source sous un autre nom et renvoie son id. */
async function copie(nom: string): Promise<string> {
  const g = structuredClone(exportSource);
  g.features[0].properties.ligne = nom;
  const r = await http().post('/admin/lignes').set(bearer(admin)).send(g);
  expect(r.status).toBe(201);
  expect(r.body.cree).toBe(true);
  copies.push(r.body.id);
  return r.body.id as string;
}

async function nuit(debut: number, fin: number): Promise<void> {
  await pool.query(`UPDATE parametre SET valeur = $2 WHERE cle = $1`, ['nuit_debut_h', debut]);
  await pool.query(`UPDATE parametre SET valeur = $2 WHERE cle = $1`, ['nuit_fin_h', fin]);
  app.get(ParametresService).invalider();
}

async function reserver(client: Compte, taxi: Taxi, nbPlaces: number) {
  const pts = await fx.points(taxi.ligneId);
  const r = await http().post('/reservations').set(bearer(client)).send({
    serviceId: taxi.serviceId,
    nbPlaces,
    priseEnCharge: pts.pec,
    depose: pts.depose,
    cleIdempotence: randomUUID(),
  });
  expect(r.status).toBe(201);
  return r.body as { id: string; tarifPlaceDh: number; tarifNuit: boolean; montantDh: number };
}

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.init();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
  admin = await fx.compte('ADMIN');
  support = await fx.compte('SUPPORT');
  const source = await fx.ligneId(SOURCE);
  const e = await http().get(`/admin/lignes/${source}/geojson`).set(bearer(admin));
  expect(e.status).toBe(200);
  exportSource = e.body;
  nuitAvant = (
    await pool.query(
      `SELECT cle, valeur FROM parametre WHERE cle IN ('nuit_debut_h', 'nuit_fin_h')`,
    )
  ).rows;
});

afterAll(async () => {
  try {
    for (const p of nuitAvant ?? []) {
      await pool.query('UPDATE parametre SET valeur = $2 WHERE cle = $1', [p.cle, p.valeur]);
    }
    if (servicesHorsFixtures.length > 0) {
      await pool.query('DELETE FROM service_taxi WHERE id = ANY($1)', [servicesHorsFixtures]);
    }
    if (fx) await fx.nettoyer(redis);
    if (copies.length > 0) await pool.query('DELETE FROM ligne WHERE id = ANY($1)', [copies]);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('droits (HR-9)', () => {
  it('SUPPORT et CLIENT : 403 sur toutes les routes de modification des lignes', async () => {
    const id = await fx.ligneId(SOURCE);
    const [client] = await fx.clients(1);
    for (const c of [support, client]) {
      const routes = [
        http().put(`/admin/lignes/${id}/tarifs`).send({ tarifDh: 6, tarifNuitDh: 9 }),
        http().get(`/admin/lignes/${id}/tarifs`),
        http().get(`/admin/lignes/${id}/geojson`),
        http().patch(`/admin/lignes/${id}`).send({ nom: 'Piratage' }),
        http().delete(`/admin/lignes/${id}`),
        http().patch(`/admin/arrets/${randomUUID()}`).send({ nom: 'Piratage' }),
      ];
      for (const r of routes) expect((await r.set(bearer(c))).status).toBe(403);
    }
  });
});

describe('P2 : export GeoJSON', () => {
  it("relu par l'import : mêmes nom, sens, tarif, tracé et arrêts", async () => {
    const id = await fx.ligneId(SOURCE);
    const d = await http().get(`/lignes/${id}`).set(bearer(admin));
    const props = exportSource.features[0].properties;
    expect(props).toEqual(
      expect.objectContaining({ ligne: SOURCE, sens: d.body.sens.toLowerCase(), tarif_dh: 6 }),
    );
    const points = exportSource.features.slice(1).map((f) => f.properties);
    expect(points.map((p) => p.nom)).toEqual(d.body.arrets.map((a: { nom: string }) => a.nom));
    expect(points[0].type).toBe('depart');
    expect(points[points.length - 1].type).toBe('arrivee');

    const copieId = await copie('Test 6-B export');
    const c = await http().get(`/lignes/${copieId}`).set(bearer(admin));
    expect(c.body.longueurM).toBe(d.body.longueurM);
    expect(c.body.trace).toEqual(d.body.trace);
    expect(c.body.arrets.map((a: { abscisseM: number }) => a.abscisseM)).toEqual(
      d.body.arrets.map((a: { abscisseM: number }) => a.abscisseM),
    );
  });
});

describe('EF-72 : tarifs de jour et de nuit', () => {
  it('modifie, garde qui et quand, historise seulement un vrai changement', async () => {
    const id = await copie('Test 6-B tarifs');
    const url = `/admin/lignes/${id}/tarifs`;
    const r = await http().put(url).set(bearer(admin)).send({ tarifDh: 7.5, tarifNuitDh: 11 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id, tarifDh: 7.5, tarifNuitDh: 11, change: true });
    const meme = await http().put(url).set(bearer(admin)).send({ tarifDh: 7.5, tarifNuitDh: 11 });
    expect(meme.body.change).toBe(false);
    const sansNuit = await http()
      .put(url)
      .set(bearer(admin))
      .send({ tarifDh: 7.5, tarifNuitDh: null });
    expect(sansNuit.body.change).toBe(true);

    const tel = (
      await pool.query<{ telephone: string }>('SELECT telephone FROM utilisateur WHERE id = $1', [
        admin.id,
      ])
    ).rows[0].telephone;
    const h = await http().get(url).set(bearer(admin));
    expect(h.body).toEqual([
      expect.objectContaining({
        ancienJourDh: 7.5,
        ancienNuitDh: 11,
        nouveauJourDh: 7.5,
        nouveauNuitDh: null,
        modifiePar: tel,
      }),
      expect.objectContaining({
        ancienJourDh: 6,
        ancienNuitDh: null,
        nouveauJourDh: 7.5,
        nouveauNuitDh: 11,
        modifiePar: tel,
      }),
    ]);
    const d = await http().get(`/lignes/${id}`).set(bearer(admin));
    expect(d.body.tarifDh).toBe(7.5);
    expect(d.body.tarifNuitDh).toBeNull();
    expect(d.body.modification.par).toBe(tel);
    expect(Date.now() - Date.parse(d.body.modification.le)).toBeLessThan(60_000);
  });

  it("le détail vu par un client n'expose pas l'auteur de la modification", async () => {
    const id = await fx.ligneId(SOURCE);
    const [client] = await fx.clients(1);
    const d = await http().get(`/lignes/${id}`).set(bearer(client));
    expect(d.status).toBe(200);
    expect(d.body).not.toHaveProperty('modification');
  });

  it('refuse un tarif nul, négatif, à 3 décimales, trop grand ou un tarif de nuit absent', async () => {
    const id = await fx.ligneId(SOURCE);
    const url = `/admin/lignes/${id}/tarifs`;
    for (const corps of [
      { tarifDh: 0, tarifNuitDh: null },
      { tarifDh: -6, tarifNuitDh: null },
      { tarifDh: 6.125, tarifNuitDh: null },
      { tarifDh: 1000, tarifNuitDh: null },
      { tarifDh: 6, tarifNuitDh: 0 },
      { tarifDh: 6 },
      { tarifDh: '6', tarifNuitDh: null },
    ]) {
      expect((await http().put(url).set(bearer(admin)).send(corps)).status).toBe(400);
    }
    expect(
      (
        await http().put(`/admin/lignes/${randomUUID()}/tarifs`).set(bearer(admin)).send({
          tarifDh: 6,
          tarifNuitDh: null,
        })
      ).status,
    ).toBe(404);
  });
});

describe('prix figé dans la réservation (migration 017)', () => {
  it('jour, nuit, sans tarif de nuit ; une modification ne change pas les réservations passées', async () => {
    const nom = 'Test 6-B prix';
    const id = await copie(nom);
    const url = `/admin/lignes/${id}/tarifs`;
    await http().put(url).set(bearer(admin)).send({ tarifDh: 6, tarifNuitDh: 9 });
    const taxi = await fx.taxi(nom);
    const [c1, c2, c3] = await fx.clients(3);

    await nuit(0, 0); // pas de nuit
    const jour = await reserver(c1, taxi, 2);
    expect(jour).toEqual(
      expect.objectContaining({ tarifPlaceDh: 6, tarifNuit: false, montantDh: 12 }),
    );

    await nuit(0, 24); // toute la journée est « de nuit »
    const deNuit = await reserver(c2, taxi, 3);
    expect(deNuit).toEqual(
      expect.objectContaining({ tarifPlaceDh: 9, tarifNuit: true, montantDh: 27 }),
    );

    await http().put(url).set(bearer(admin)).send({ tarifDh: 8, tarifNuitDh: null });
    const sansTarifNuit = await reserver(c3, taxi, 1);
    expect(sansTarifNuit).toEqual(
      expect.objectContaining({ tarifPlaceDh: 8, tarifNuit: false, montantDh: 8 }),
    );

    // Les réservations déjà créées gardent leur prix, dans l'historique du client aussi.
    const h1 = await http().get('/reservations').set(bearer(c1));
    const h2 = await http().get('/reservations').set(bearer(c2));
    expect(h1.body[0]).toEqual(
      expect.objectContaining({ id: jour.id, tarifPlaceDh: 6, montantDh: 12 }),
    );
    expect(h2.body[0]).toEqual(
      expect.objectContaining({ id: deNuit.id, tarifPlaceDh: 9, tarifNuit: true, montantDh: 27 }),
    );

    // EF-58 : le détail d'un service passé montre aussi le prix figé.
    await pool.query(
      `UPDATE reservation SET etat = 'ANNULEE', motif_annulation = 'SYSTEME' WHERE service_id = $1`,
      [taxi.serviceId],
    );
    await pool.query('UPDATE service_taxi SET fin = now(), places_reservees = 0 WHERE id = $1', [
      taxi.serviceId,
    ]);
    const s = await http().get(`/services/${taxi.serviceId}`).set(bearer(taxi.chauffeur));
    expect(s.status).toBe(200);
    expect(s.body.reservations.map((r: { montantDh: number }) => r.montantDh)).toEqual([12, 27, 8]);
  });

  it('est_de_nuit : plage UTC qui passe minuit, bornes, plage de jour, plage vide', async () => {
    const cas: [string, number, number, boolean][] = [
      ['2026-12-20T19:59:59Z', 20, 6, false],
      ['2026-12-20T20:00:00Z', 20, 6, true],
      ['2026-12-20T23:30:00Z', 20, 6, true],
      ['2026-12-21T05:59:59Z', 20, 6, true],
      ['2026-12-21T06:00:00Z', 20, 6, false],
      ['2026-12-21T12:00:00Z', 20, 6, false],
      ['2026-12-21T08:00:00Z', 8, 17, true],
      ['2026-12-21T17:00:00Z', 8, 17, false],
      ['2026-12-21T07:59:00Z', 8, 17, false],
      ['2026-12-21T03:00:00Z', 5, 5, false],
    ];
    for (const [instant, debut, fin, attendu] of cas) {
      const r = await pool.query<{ n: boolean }>('SELECT est_de_nuit($1, $2, $3) AS n', [
        instant,
        debut,
        fin,
      ]);
      expect([instant, debut, fin, r.rows[0].n]).toEqual([instant, debut, fin, attendu]);
    }
  });

  it('le prix est NOT NULL et les paramètres de nuit valent 20 et 6 après la migration', async () => {
    const col = await pool.query<{ column_name: string; is_nullable: string }>(
      `SELECT column_name, is_nullable FROM information_schema.columns
        WHERE table_name = 'reservation' AND column_name IN ('tarif_place_dh', 'tarif_nuit')`,
    );
    expect(col.rows.map((c) => c.is_nullable)).toEqual(['NO', 'NO']);
    expect(Object.fromEntries(nuitAvant.map((p) => [p.cle, p.valeur]))).toEqual({
      nuit_debut_h: '20',
      nuit_fin_h: '6',
    });
  });
});

describe('import d’une ligne existante : les tarifs ne changent pas', () => {
  it('POST /admin/lignes et le script gardent les tarifs du back-office et leur historique', async () => {
    const nom = 'Test 6-B réimport tarifs';
    const id = await copie(nom);
    const url = `/admin/lignes/${id}/tarifs`;
    await http().put(url).set(bearer(admin)).send({ tarifDh: 8, tarifNuitDh: 12 });

    // Fichier avec d'autres tarifs (6 DH, nuit 9 DH) et un tracé raccourci d'un point.
    const g = structuredClone(exportSource) as {
      features: { geometry?: { coordinates: unknown[] }; properties: Record<string, unknown> }[];
    };
    g.features[0].properties.ligne = nom;
    g.features[0].properties.tarif_dh = 6;
    g.features[0].properties.tarif_nuit_dh = 9;
    g.features[0].geometry!.coordinates.pop();
    const r = await http().post('/admin/lignes').set(bearer(admin)).send(g);
    expect(r.status).toBe(201);
    expect(r.body).toEqual(expect.objectContaining({ id, cree: false }));

    // Même fichier par le chemin du script (npm run importer:geojson), sans auteur.
    const c = await pool.connect();
    try {
      const villeId = (await c.query('SELECT ville_id FROM ligne WHERE id = $1', [id])).rows[0]
        .ville_id as string;
      expect(await enregistrerLigne(c, villeId, analyserGeojson(g))).toEqual({ id, cree: false });
    } finally {
      c.release();
    }

    const d = await http().get(`/lignes/${id}`).set(bearer(admin));
    expect(d.body.tarifDh).toBe(8);
    expect(d.body.tarifNuitDh).toBe(12);
    // Le tracé, lui, a bien été remplacé : un point de moins.
    expect(d.body.trace.coordinates).toHaveLength(g.features[0].geometry!.coordinates.length);
    // Une seule entrée d'historique : celle du back-office.
    const h = await http().get(url).set(bearer(admin));
    expect(h.body).toHaveLength(1);
    expect(h.body[0]).toEqual(expect.objectContaining({ nouveauJourDh: 8, nouveauNuitDh: 12 }));
  });

  it('une nouvelle ligne prend les tarifs du fichier, tarif de nuit compris', async () => {
    const g = structuredClone(exportSource);
    g.features[0].properties.ligne = 'Test 6-B nouvelle avec nuit';
    g.features[0].properties.tarif_dh = 7;
    g.features[0].properties.tarif_nuit_dh = 10.5;
    const r = await http().post('/admin/lignes').set(bearer(admin)).send(g);
    expect(r.status).toBe(201);
    copies.push(r.body.id);
    const d = await http().get(`/lignes/${r.body.id}`).set(bearer(admin));
    expect([d.body.tarifDh, d.body.tarifNuitDh]).toEqual([7, 10.5]);
  });
});

describe('renommages', () => {
  it('ligne : renomme, 409 sur un nom déjà pris (casse ignorée), 400 si rien à modifier', async () => {
    const id = await copie('Test 6-B nom');
    const r = await http()
      .patch(`/admin/lignes/${id}`)
      .set(bearer(admin))
      .send({ nom: '  Test 6-B nom changé  ' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id, nom: 'Test 6-B nom changé', active: true });
    const doublon = await http()
      .patch(`/admin/lignes/${id}`)
      .set(bearer(admin))
      .send({ nom: SOURCE.toUpperCase() });
    expect(doublon.status).toBe(409);
    expect((await http().patch(`/admin/lignes/${id}`).set(bearer(admin)).send({})).status).toBe(
      400,
    );
    expect(
      (await http().patch(`/admin/lignes/${id}`).set(bearer(admin)).send({ nom: 'ab' })).status,
    ).toBe(400);
  });

  it('arrêt : renomme pendant un service ouvert, 404 pour un arrêt inconnu', async () => {
    const nom = 'Test 6-B arrêt';
    const id = await copie(nom);
    await fx.taxi(nom);
    const d = await http().get(`/lignes/${id}`).set(bearer(admin));
    const arret = d.body.arrets[1];
    const r = await http()
      .patch(`/admin/arrets/${arret.id}`)
      .set(bearer(admin))
      .send({ nom: 'Arrêt renommé' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id: arret.id, ligneId: id, nom: 'Arrêt renommé' });
    const apres = await http().get(`/lignes/${id}`).set(bearer(admin));
    expect(apres.body.arrets[1]).toEqual({ ...arret, nom: 'Arrêt renommé' });
    expect(
      (await http().patch(`/admin/arrets/${randomUUID()}`).set(bearer(admin)).send({ nom: 'X1' }))
        .status,
    ).toBe(404);
  });
});

describe('désactivation et réimport avec des services ouverts', () => {
  it('409 SERVICES_OUVERTS avec la liste des taxis, puis 200 une fois le service fermé', async () => {
    const nom = 'Test 6-B désactivation';
    const id = await copie(nom);
    const taxi = await fx.taxi(nom);
    const r = await http().patch(`/admin/lignes/${id}`).set(bearer(admin)).send({ active: false });
    expect(r.status).toBe(409);
    expect(r.body).toEqual(
      expect.objectContaining({
        code: 'SERVICES_OUVERTS',
        services: [expect.objectContaining({ serviceId: taxi.serviceId, numeroTaxi: '999' })],
      }),
    );
    // P1 : le réimport de la même ligne est refusé pour la même raison.
    const g = structuredClone(exportSource);
    g.features[0].properties.ligne = nom;
    const reimport = await http().post('/admin/lignes').set(bearer(admin)).send(g);
    expect(reimport.status).toBe(409);
    expect(reimport.body.code).toBe('SERVICES_OUVERTS');

    await pool.query('UPDATE service_taxi SET fin = now() WHERE id = $1', [taxi.serviceId]);
    const ok = await http().patch(`/admin/lignes/${id}`).set(bearer(admin)).send({ active: false });
    expect(ok.body).toEqual({ id, nom, active: false });
    const reactive = await http()
      .patch(`/admin/lignes/${id}`)
      .set(bearer(admin))
      .send({ active: true });
    expect(reactive.body.active).toBe(true);
    const reimportOk = await http().post('/admin/lignes').set(bearer(admin)).send(g);
    expect(reimportOk.status).toBe(201);
    expect(reimportOk.body).toEqual(expect.objectContaining({ id, cree: false }));
  });

  it('désactivation et ouverture de service simultanées : jamais de service sur une ligne inactive (5 fois)', async () => {
    const nom = 'Test 6-B concurrence';
    const id = await copie(nom);
    const taxi = await fx.taxi(nom);
    await pool.query('UPDATE service_taxi SET fin = now() WHERE id = $1', [taxi.serviceId]);
    const issues = new Set<string>();

    for (let i = 0; i < 5; i++) {
      const [ouverture, desactivation] = await Promise.all([
        http()
          .post('/services')
          .set(bearer(taxi.chauffeur))
          .send({ vehiculeId: taxi.vehiculeId, ligneId: id, placesLibres: 4 }),
        http().patch(`/admin/lignes/${id}`).set(bearer(admin)).send({ active: false }),
      ]);
      if (ouverture.status === 201) servicesHorsFixtures.push(ouverture.body.id);
      // Exactement une des deux requêtes réussit.
      expect([ouverture.status, desactivation.status].sort()).toEqual(
        ouverture.status === 201 ? [201, 409] : [200, 409],
      );
      issues.add(ouverture.status === 201 ? 'service ouvert' : 'ligne désactivée');

      const etat = await pool.query<{ active: boolean; ouverts: number }>(
        `SELECT l.active, (SELECT count(*)::int FROM service_taxi s
                            WHERE s.ligne_id = l.id AND s.fin IS NULL) AS ouverts
           FROM ligne l WHERE l.id = $1`,
        [id],
      );
      expect(etat.rows[0].active === false && etat.rows[0].ouverts > 0).toBe(false);

      // Remise à zéro pour le tour suivant.
      await pool.query('UPDATE service_taxi SET fin = now() WHERE ligne_id = $1 AND fin IS NULL', [
        id,
      ]);
      await pool.query('UPDATE ligne SET active = true WHERE id = $1', [id]);
    }
    expect(issues.size).toBeGreaterThan(0);
  });
});

describe('suppression', () => {
  it('409 LIGNE_UTILISEE si un service a existé, même fermé ; 204 pour une ligne jamais utilisée', async () => {
    const nom = 'Test 6-B utilisée';
    const utilisee = await copie(nom);
    const taxi = await fx.taxi(nom);
    await pool.query('UPDATE service_taxi SET fin = now() WHERE id = $1', [taxi.serviceId]);
    const refus = await http().delete(`/admin/lignes/${utilisee}`).set(bearer(admin));
    expect(refus.status).toBe(409);
    expect(refus.body).toEqual(expect.objectContaining({ code: 'LIGNE_UTILISEE', services: 1 }));

    const neuve = await copie('Test 6-B jamais utilisée');
    await http()
      .put(`/admin/lignes/${neuve}/tarifs`)
      .set(bearer(admin))
      .send({ tarifDh: 7, tarifNuitDh: 10 });
    await pool.query(
      `INSERT INTO prevision_demande (ligne_id, creneau_debut, demandes_prevues, version_modele)
       VALUES ($1, now(), 3, 'test-6b')`,
      [neuve],
    );
    const ok = await http().delete(`/admin/lignes/${neuve}`).set(bearer(admin));
    expect(ok.status).toBe(204);
    for (const table of ['ligne', 'arret', 'tarif_ligne_historique', 'prevision_demande']) {
      const col = table === 'ligne' ? 'id' : 'ligne_id';
      const r = await pool.query(`SELECT 1 FROM ${table} WHERE ${col} = $1`, [neuve]);
      expect([table, r.rows.length]).toEqual([table, 0]);
    }
    expect((await http().get(`/lignes/${neuve}`).set(bearer(admin))).status).toBe(404);
    expect((await http().delete(`/admin/lignes/${neuve}`).set(bearer(admin))).status).toBe(404);
  });
});
