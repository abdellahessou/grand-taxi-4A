import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { cleResa, cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { REDIS } from '../../src/redis/redis.module';
import { INTERVALLE_MIN_MS } from '../../src/temps-reel/regles';
import { Compte, Fixtures, Taxi } from '../support/fixtures';

/*
 * Partie 5B-bis : projection commune projeter_sur_ligne (migration 012).
 *
 * Deux lignes synthétiques, ajoutées le temps des tests, dans le rectangle de Rabat :
 * - « aller-retour » : 1 000 m vers l'est, demi-tour, 1 000 m vers l'ouest sur une chaussée
 *   parallèle à 40 m (abscisse x sur l'aller ↔ 2 040 − x sur le retour) ;
 * - « croisement » : est 600 m, nord 300 m, ouest 300 m, sud 600 m ; le dernier tronçon recoupe
 *   le premier à l'abscisse 300 (et 1 500 sur le dernier tronçon).
 * Et les trois tracés réels recalés qui ne sont pas simples (ST_IsSimple faux) :
 *   BC→HR : boucle 1 250–1 650 (1 350 ↔ 1 574), HR→A : boucle 6 000–6 450 (6 100 ↔ 6 308,
 *   6 216 ↔ 6 400 à 26 m), HR→BC : croisement 8 850–8 935.
 * Objectif (plan validé) : avec 15 m d'erreur GPS, l'abscisse du taxi reste à moins de 30 m
 * de l'abscisse vraie, sur tout le trajet.
 */
const O = { lon: -6.84, lat: 33.97 };
const M_LAT = 110_900; // mètres par degré de latitude
const M_LON = 92_300; // mètres par degré de longitude à 33,97° N
const ligneWkt = (pts: [number, number][]) =>
  `LINESTRING(${pts.map(([x, y]) => `${O.lon + x / M_LON} ${O.lat + y / M_LAT}`).join(', ')})`;

const ALLER_RETOUR = 'Test 5B-bis aller-retour';
const CROISEMENT = 'Test 5B-bis croisement';
const BC_HR = 'Bab Chellah → Hay Riad';
const HR_A = 'Hay Riad → Agdal';
const HR_BC = 'Hay Riad → Bab Chellah';
const A_HR = 'Agdal → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let urlApi: string;
const lignes: Record<string, string> = {};
const sockets: Socket[] = [];
const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

interface Pt {
  lon: number;
  lat: number;
}

/** Point du tracé à l'abscisse m, décalé de d mètres vers le cap (en degrés). */
async function pointA(ligne: string, m: number, d = 0, cap = 0): Promise<Pt> {
  const r = await pool.query<Pt>(
    `SELECT ST_X(p::geometry) AS lon, ST_Y(p::geometry) AS lat
       FROM (SELECT ST_Project(ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1))
                               ::geography, $3::float, radians($4::float)) AS p
               FROM ligne WHERE id = $1) x`,
    [lignes[ligne], m, d, cap],
  );
  return r.rows[0];
}

async function projeter(
  ligne: string,
  p: Pt,
  min: number | null = null,
  max: number | null = null,
  attendue: number | null = null,
) {
  const r = await pool.query<{ abscisse: number; distance: number }>(
    `SELECT abscisse_m AS abscisse, distance_m AS distance
       FROM projeter_sur_ligne($1, ST_SetSRID(ST_MakePoint($2, $3), 4326), $4, $5, $6)`,
    [lignes[ligne], p.lon, p.lat, min, max, attendue],
  );
  return r.rows[0];
}

/** Projection d'avant la correction : ST_LineLocatePoint sur le tracé entier. */
async function projeterAvant(ligne: string, p: Pt): Promise<number> {
  const r = await pool.query<{ a: number }>(
    `SELECT ST_LineLocatePoint(trace, ST_SetSRID(ST_MakePoint($2, $3), 4326)) * longueur_m AS a
       FROM ligne WHERE id = $1`,
    [lignes[ligne], p.lon, p.lat],
  );
  return r.rows[0].a;
}

async function connecter(c: Compte): Promise<Socket> {
  const s = io(urlApi, {
    auth: { token: c.jeton },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(s);
  await new Promise<void>((ok, ko) => {
    s.once('connect', () => ok());
    s.once('connect_error', (e) => ko(e));
  });
  await pause(100);
  return s;
}

/** Horloge simulée du téléphone : chaque position avance de pas ÷ vitesse, comme un vrai
 *  taxi (une position tous les 20 m à 30 km/h = toutes les 2,4 s). Elle part 10 min dans le
 *  passé pour ne jamais être « dans le futur » pour l'API. */
let horloge = Date.now() - 600_000;

/** Envoie une position (en reculant last_seen d'une seconde, comme les tests 4D). */
async function envoyer(s: Socket, taxi: Taxi, p: Pt, vitesse = 30, dtMs = 2400) {
  const vu = await redis.hget(cleTaxi(taxi.serviceId), 'last_seen');
  if (vu) await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', Number(vu) - INTERVALLE_MIN_MS);
  horloge = Math.min(horloge + dtMs, Date.now());
  return (await s.timeout(5000).emitWithAck('position', {
    ...p,
    vitesse,
    horodatage: horloge,
  })) as { ok: boolean; abscisse?: number };
}

/** Taxi qui roule de « de » à « a » par pas de « pas » mètres, avec 15 m d'erreur GPS dans
 *  8 directions qui tournent. Renvoie, pour chaque position, l'abscisse vraie et la reçue. */
async function parcourir(ligne: string, de: number, a: number, pas = 20) {
  const taxi = await fx.taxi(ligne);
  const ws = await connecter(taxi.chauffeur);
  horloge = Date.now() - 600_000;
  const releves: { vraie: number; recue: number; avant: number }[] = [];
  let i = 0;
  for (let m = de; m <= a; m += pas, i++) {
    const p = await pointA(ligne, m, 15, (i * 45) % 360);
    const accuse = await envoyer(ws, taxi, p);
    expect(accuse.ok).toBe(true);
    releves.push({ vraie: m, recue: accuse.abscisse!, avant: await projeterAvant(ligne, p) });
  }
  return releves;
}

const ecartMax = (r: { vraie: number; recue: number }[]) =>
  Math.max(...r.map((x) => Math.abs(x.recue - x.vraie)));
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.listen(0, '127.0.0.1');
  urlApi = await app.getUrl();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));

  const synthetiques: [string, [number, number][]][] = [
    [
      ALLER_RETOUR,
      [
        [0, 0],
        [1000, 0],
        [1000, 40],
        [0, 40],
      ],
    ],
    [
      CROISEMENT,
      [
        [0, 0],
        [600, 0],
        [600, 300],
        [300, 300],
        [300, -300],
      ],
    ],
  ];
  await pool.query('DELETE FROM ligne WHERE nom LIKE $1', ['Test 5B-bis %']);
  for (const [nom, pts] of synthetiques) {
    await pool.query(
      `INSERT INTO ligne (ville_id, nom, sens, trace, longueur_m, tarif_dh)
       SELECT (SELECT id FROM ville LIMIT 1), $1, 'ALLER', g, round(ST_Length(g::geography)), 6
         FROM (SELECT ST_GeomFromText($2, 4326) AS g) x`,
      [nom, ligneWkt(pts)],
    );
  }
  for (const nom of [ALLER_RETOUR, CROISEMENT, BC_HR, HR_A, HR_BC, A_HR]) {
    lignes[nom] = await fx.ligneId(nom);
  }
});

afterAll(async () => {
  try {
    sockets.forEach((s) => s.disconnect());
    if (fx) await fx.nettoyer(redis);
    await pool?.query('DELETE FROM ligne WHERE nom LIKE $1', ['Test 5B-bis %']);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('projeter_sur_ligne : lignes synthétiques', () => {
  it('a les longueurs attendues', async () => {
    const r = await pool.query<{ nom: string; longueur_m: number }>(
      'SELECT nom, longueur_m FROM ligne WHERE nom LIKE $1 ORDER BY nom',
      ['Test 5B-bis %'],
    );
    expect(r.rows).toHaveLength(2);
    for (const x of r.rows) {
      expect(Math.abs(x.longueur_m - (x.nom === CROISEMENT ? 1800 : 2040))).toBeLessThan(5);
    }
  });

  it('point fixe (D2 a) : sur une chaussée nette, ce passage ; entre les deux, le premier', async () => {
    // Pile sur le retour (40 m de l'aller) : seul le retour est à moins de 0 + 20 m.
    const retour = await projeter(ALLER_RETOUR, await pointA(ALLER_RETOUR, 1700));
    expect(Math.abs(retour.abscisse - 1700)).toBeLessThan(5);
    // À 20 m des deux chaussées : indiscernable, premier passage (aller, x = 340).
    const milieu = await projeter(ALLER_RETOUR, await pointA(ALLER_RETOUR, 340, 20, 0));
    expect(Math.abs(milieu.abscisse - 340)).toBeLessThan(5);
    // Au croisement : premier passage (300 et non 1 500).
    const croix = await projeter(CROISEMENT, await pointA(CROISEMENT, 300));
    expect(Math.abs(croix.abscisse - 300)).toBeLessThan(5);
  });

  it('intervalle : bornes respectées, et ramené au point min si l’intervalle est vide', async () => {
    const p = await pointA(ALLER_RETOUR, 340, 20, 0);
    const apres = await projeter(ALLER_RETOUR, p, 1000);
    expect(Math.abs(apres.abscisse - 1700)).toBeLessThan(5);
    const vide = await projeter(ALLER_RETOUR, p, 1200, 1100);
    expect(vide.abscisse).toBeCloseTo(1200, 3);
  });

  it('taxi : abscisse attendue pour départager deux passages indiscernables', async () => {
    // Second passage du croisement vers 1 525 (abscisses en fraction plane × longueur : un
    // tronçon nord-sud « compte » un peu plus qu'un tronçon est-ouest, voir la migration).
    const p = await pointA(CROISEMENT, 300, 5, 45);
    expect((await projeter(CROISEMENT, p, null, null, 1490)).abscisse).toBeGreaterThan(1450);
    expect((await projeter(CROISEMENT, p, null, null, 290)).abscisse).toBeLessThan(320);
  });

  it('taxi aller puis retour : abscisse croissante, à 30 m près, sur tout le trajet', async () => {
    const r = await parcourir(ALLER_RETOUR, 0, 2040);
    expect(ecartMax(r)).toBeLessThan(30);
    for (let i = 1; i < r.length; i++) expect(r[i].recue).toBeGreaterThan(r[i - 1].recue - 30);
  });

  it('taxi sur le croisement : pas de saut', async () => {
    const r = await parcourir(CROISEMENT, 0, 1800);
    expect(ecartMax(r)).toBeLessThan(30);
  });
});

describe('projeter_sur_ligne : tracés réels non simples, 15 m d’erreur GPS', () => {
  it.each([
    [BC_HR, 1200, 1700],
    [HR_A, 5950, 6450],
    [HR_BC, 8800, 9000],
  ])('%s de %i à %i : écart < 30 m', async (ligne, de, a) => {
    const r = await parcourir(ligne, de, a);
    expect(ecartMax(r)).toBeLessThan(30);
  });

  it('les deux boucles faisaient bien sauter l’ancienne projection', async () => {
    for (const [ligne, de, a] of [
      [BC_HR, 1310, 1610],
      [HR_A, 6050, 6400],
    ] as const) {
      const avant: number[] = [];
      for (let m = de, i = 0; m <= a; m += 20, i++) {
        avant.push(Math.abs((await projeterAvant(ligne, await pointA(ligne, m, 15, i * 45))) - m));
      }
      expect(Math.max(...avant)).toBeGreaterThan(150);
    }
  });

  it('reprise du tracé entier après plus de position_retrait_s sans position', async () => {
    const taxi = await fx.taxi(HR_A);
    const ws = await connecter(taxi.chauffeur);
    horloge = Date.now() - 600_000;
    expect((await envoyer(ws, taxi, await pointA(HR_A, 1000))).abscisse).toBeCloseTo(1000, -1);
    // 61 s plus tard (horodatage reculé de la précédente), le taxi est 5 km plus loin.
    const a = await envoyer(ws, taxi, await pointA(HR_A, 6000), 30, 61_000);
    expect(Math.abs(a.abscisse! - 6000)).toBeLessThan(5);
  });

  it('non-régression sur Agdal → Hay Riad (tracé simple) : mêmes abscisses à 1 m près', async () => {
    expect(
      (
        await pool.query<{ s: boolean }>(
          'SELECT ST_IsSimple(trace) AS s FROM ligne WHERE id = $1',
          [lignes[A_HR]],
        )
      ).rows[0].s,
    ).toBe(true);
    for (let m = 0, i = 0; m <= 6300; m += 150, i++) {
      const p = await pointA(A_HR, m, 15, i * 45);
      expect(
        Math.abs((await projeter(A_HR, p)).abscisse - (await projeterAvant(A_HR, p))),
      ).toBeLessThan(1);
    }
    const arrets = await pool.query<{ abscisse_m: number }>(
      'SELECT abscisse_m FROM arret WHERE ligne_id = $1 ORDER BY ordre',
      [lignes[A_HR]],
    );
    expect(arrets.rows.map((x) => x.abscisse_m)).toEqual([0, 912, 2056, 5231, 6313]);
  });
});

describe('détection : condition d’abscisse (correction 2 du plan 5B-bis)', () => {
  /** Réservation à bord ou acceptée, points donnés par abscisse. */
  async function reservation(ligne: string, pecM: number, deposeM: number, aBord: boolean) {
    const taxi = await fx.taxi(ligne);
    const ws = await connecter(taxi.chauffeur);
    horloge = Date.now() - 600_000;
    await envoyer(ws, taxi, await pointA(ligne, Math.max(pecM - 400, 0)), 0);
    const [client] = await fx.clients(1);
    const r = await http()
      .post('/reservations')
      .set(bearer(client))
      .send({
        serviceId: taxi.serviceId,
        nbPlaces: 1,
        priseEnCharge: await pointA(ligne, pecM),
        depose: await pointA(ligne, deposeM),
        cleIdempotence: randomUUID(),
      });
    expect(r.status).toBe(201);
    expect(Math.abs(r.body.abscisseDeposeM - deposeM)).toBeLessThan(5);
    const id = r.body.id as string;
    expect(
      (await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur))).status,
    ).toBe(200);
    if (aBord) {
      await envoyer(ws, taxi, await pointA(ligne, pecM), 0);
      const pec = await http()
        .post(`/reservations/${id}/prise-en-charge`)
        .set(bearer(taxi.chauffeur));
      expect(pec.status).toBe(200);
    }
    return { taxi, ws, id };
  }

  const etat = async (id: string) =>
    (await pool.query<{ etat: string }>('SELECT etat FROM reservation WHERE id = $1', [id])).rows[0]
      .etat;

  /** Roule de « de » à « a » (positions exactes) et renvoie l'abscisse où l'état est passé à
   *  TERMINEE, ou null. */
  async function rouler(ligne: string, taxi: Taxi, ws: Socket, id: string, de: number, a: number) {
    for (let m = de; m <= a; m += 20) {
      await envoyer(ws, taxi, await pointA(ligne, m), 30);
      if ((await etat(id)) === 'TERMINEE') return m;
    }
    return null;
  }

  it('ligne synthétique : la dépose sur le retour n’est pas déclenchée au passage de l’aller', async () => {
    // Dépose à 1 700 (retour), à 40 m de l'aller en x = 340.
    const { taxi, ws, id } = await reservation(ALLER_RETOUR, 200, 1700, true);
    const fin = await rouler(ALLER_RETOUR, taxi, ws, id, 220, 2040);
    expect(fin).not.toBeNull();
    expect(fin!).toBeGreaterThanOrEqual(1600);
  });

  it('ligne synthétique : au passage de l’aller devant le point du retour, pas d’attente', async () => {
    const taxi = await fx.taxi(ALLER_RETOUR);
    const ws = await connecter(taxi.chauffeur);
    horloge = Date.now() - 600_000;
    await envoyer(ws, taxi, await pointA(ALLER_RETOUR, 300), 0);
    const [client] = await fx.clients(1);
    const r = await http()
      .post('/reservations')
      .set(bearer(client))
      .send({
        serviceId: taxi.serviceId,
        nbPlaces: 1,
        priseEnCharge: await pointA(ALLER_RETOUR, 1500),
        depose: await pointA(ALLER_RETOUR, 1900),
        cleIdempotence: randomUUID(),
      });
    expect(r.status).toBe(201);
    const id = r.body.id as string;
    expect(
      (await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur))).status,
    ).toBe(200);
    // Le taxi passe en x = 540, à 40 m du point : approche oui (inchangée), attente non.
    for (let m = 320; m <= 700; m += 20) {
      await envoyer(ws, taxi, await pointA(ALLER_RETOUR, m), 30);
    }
    expect(await etat(id)).toBe('EN_APPROCHE');
    expect(await redis.hget(cleResa(id), 'attente_debut')).toBeNull();
    for (let m = 720; m <= 1500; m += 20) {
      await envoyer(ws, taxi, await pointA(ALLER_RETOUR, m), 30);
    }
    await pause(100);
    expect(await redis.hget(cleResa(id), 'attente_debut')).not.toBeNull();
  });

  it('Hay Riad → Agdal, boucle 6 050–6 400 : dépose en 6 400 pas déclenchée en 6 216', async () => {
    // 6 400 est à 26 m de la chaussée parcourue en 6 216.
    const { taxi, ws, id } = await reservation(HR_A, 5600, 6400, true);
    const fin = await rouler(HR_A, taxi, ws, id, 5620, 6500);
    expect(fin).not.toBeNull();
    expect(fin!).toBeGreaterThanOrEqual(6300);
  });
});
