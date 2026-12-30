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
import { CLE_TAXIS_VUS, cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { ParametresService } from '../../src/parametres/parametres.service';
import { REDIS } from '../../src/redis/redis.module';
import { recalculerNoteMoyenne } from '../../src/reservations/apres-course.service';
import { INTERVALLE_MIN_MS } from '../../src/temps-reel/regles';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';

/*
 * Partie 5B (extensions de l'API pour l'app client) contre PostGIS et Redis réels :
 * A1 évaluation, A2 signalement, A3 champs des réservations, A5 « Je descends ici »,
 * A6 paramètres publics. Mêmes repères que temps-reel-4d : sur LIGNE, prise en charge à
 * l'arrêt 2 (912 m) et dépose à l'arrêt 4 (5231 m).
 */

const LIGNE = 'Agdal → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let urlApi: string;
let ligneId: string;
let points: Points;
const sockets: Socket[] = [];

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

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

async function pointA(m: number) {
  const r = await pool.query<{ lon: number; lat: number }>(
    `SELECT ST_X(p) AS lon, ST_Y(p) AS lat
       FROM (SELECT ST_LineInterpolatePoint(trace, LEAST($2::float / longueur_m, 1)) AS p
               FROM ligne WHERE id = $1) x`,
    [ligneId, m],
  );
  return r.rows[0];
}

let dernierHorodatage = 0;

/** Position du taxi à l'abscisse m (même procédé que temps-reel-4d). */
async function position(s: Socket, taxi: Taxi, m: number, vitesse = 0) {
  const vu = await redis.hget(cleTaxi(taxi.serviceId), 'last_seen');
  if (vu) await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', Number(vu) - INTERVALLE_MIN_MS);
  dernierHorodatage = Math.max(Date.now(), dernierHorodatage + 1);
  const a = (await s.timeout(5000).emitWithAck('position', {
    ...(await pointA(m)),
    vitesse,
    horodatage: dernierHorodatage,
  })) as { ok: boolean };
  expect(a.ok).toBe(true);
}

async function demander(client: Compte, taxi: Taxi, nbPlaces = 1) {
  const r = await http().post('/reservations').set(bearer(client)).send({
    serviceId: taxi.serviceId,
    nbPlaces,
    priseEnCharge: points.pec,
    depose: points.depose,
    cleIdempotence: randomUUID(),
  });
  expect(r.status).toBe(201);
  return r.body as { id: string } & Record<string, unknown>;
}

const action = (c: Compte, id: string, nom: string) =>
  http().post(`/reservations/${id}/${nom}`).set(bearer(c));

async function etat(id: string): Promise<string> {
  const r = await pool.query<{ etat: string }>('SELECT etat FROM reservation WHERE id = $1', [id]);
  return r.rows[0].etat;
}

/** Course complète jusqu'à TERMINEE par les routes du chauffeur (sans positions). */
async function courseTerminee(client: Compte, taxi: Taxi): Promise<string> {
  const { id } = await demander(client, taxi);
  expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
  await pool.query("UPDATE reservation SET etat = 'EN_APPROCHE' WHERE id = $1", [id]);
  expect((await action(taxi.chauffeur, id, 'prise-en-charge')).status).toBe(200);
  expect((await action(taxi.chauffeur, id, 'depose')).status).toBe(200);
  return id;
}

async function noteMoyenne(taxi: Taxi): Promise<number | null> {
  const r = await pool.query<{ n: number | null }>(
    'SELECT note_moyenne::float AS n FROM chauffeur WHERE id = $1',
    [taxi.chauffeurId],
  );
  return r.rows[0].n;
}

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.listen(0, '127.0.0.1');
  urlApi = await app.getUrl();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
  ligneId = await fx.ligneId(LIGNE);
  points = await fx.points(ligneId);
});

afterAll(async () => {
  try {
    sockets.forEach((s) => s.disconnect());
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('A6 : GET /parametres/publics', () => {
  it('refuse une requête sans jeton (401)', async () => {
    expect((await http().get('/parametres/publics')).status).toBe(401);
  });

  it('renvoie seulement la liste blanche, à tout rôle connecté', async () => {
    const [client] = await fx.clients(1);
    const chauffeur = await fx.compte('CHAUFFEUR');
    for (const c of [client, chauffeur]) {
      const r = await http().get('/parametres/publics').set(bearer(c));
      expect(r.status).toBe(200);
      expect(r.body).toEqual({
        corridor_m: 300,
        // 6-C (RM-09) : l'app accepte une destination jusqu'à marche_max_m d'un tracé.
        marche_max_m: 500,
        // RM-11 : la carte du client explique le blocage d'un taxi à la station.
        station_rayon_m: 150,
        position_mouvement_s: 5,
        position_arret_s: 15,
        arret_vitesse_kmh: 5,
        terminus_distance_m: 300,
      });
    }
  });

  it("n'expose aucune autre clé de la table parametre", async () => {
    const [client] = await fx.clients(1);
    const r = await http().get('/parametres/publics').set(bearer(client));
    const toutes = await pool.query<{ cle: string }>('SELECT cle FROM parametre');
    const cachees = toutes.rows
      .map((x) => x.cle)
      .filter(
        (c) =>
          ![
            'corridor_m',
            'marche_max_m',
            'station_rayon_m',
            'position_mouvement_s',
            'position_arret_s',
            'arret_vitesse_kmh',
            'terminus_distance_m',
          ].includes(c),
      );
    expect(cachees.length).toBeGreaterThan(5);
    expect(cachees).toContain('expiration_demande_s');
    for (const c of cachees) expect(r.body).not.toHaveProperty(c);
  });
});

describe('A3 : champs ajoutés aux réservations', () => {
  it('numéro du taxi, ligne, note du chauffeur et note donnée, partout', async () => {
    const taxi = await fx.taxi(LIGNE);
    await fx.noter(taxi, 4.6);
    const [client] = await fx.clients(1);
    const creee = await demander(client, taxi, 2);
    const attendu = {
      numeroTaxi: '999',
      ligneNom: LIGNE,
      noteChauffeur: 4.6,
      noteDonnee: null,
    };
    expect(creee).toMatchObject(attendu);
    const courante = await http().get('/reservations/courante').set(bearer(client));
    expect(courante.body).toMatchObject(attendu);
    const detail = await http().get(`/reservations/${creee.id}`).set(bearer(client));
    expect(detail.body).toMatchObject(attendu);
    const hist = await http().get('/reservations').set(bearer(client));
    expect(hist.body[0]).toMatchObject({ id: creee.id, ...attendu });
  });
});

describe('A1 : évaluation du chauffeur (EF-11)', () => {
  it('refuse avant la fin de la course, puis accepte une seule note', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const { id } = await demander(client, taxi);
    const tot = await http()
      .post(`/reservations/${id}/evaluation`)
      .set(bearer(client))
      .send({ note: 4 });
    expect(tot.status).toBe(409);
    expect(tot.body.message).toBe('Vous pourrez noter le chauffeur à la fin de la course');

    expect((await action(client, id, 'annuler')).status).toBe(200);
    const id2 = await courseTerminee(client, taxi);
    const r = await http()
      .post(`/reservations/${id2}/evaluation`)
      .set(bearer(client))
      .send({ note: 4 });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ reservationId: id2, note: 4, noteChauffeur: 4 });

    const encore = await http()
      .post(`/reservations/${id2}/evaluation`)
      .set(bearer(client))
      .send({ note: 5 });
    expect(encore.status).toBe(409);
    expect(encore.body.message).toBe('Vous avez déjà noté cette course');

    const hist = await http().get('/reservations').set(bearer(client));
    expect(hist.body.find((x: { id: string }) => x.id === id2).noteDonnee).toBe(4);
  });

  it('recalcule la moyenne et ignore les évaluations masquées (fonction commune, 5D)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [a, b, c] = await fx.clients(3);
    const notes: [Compte, number][] = [
      [a, 5],
      [b, 4],
      [c, 2],
    ];
    const ids: string[] = [];
    for (const [client, note] of notes) {
      const id = await courseTerminee(client, taxi);
      ids.push(id);
      const r = await http()
        .post(`/reservations/${id}/evaluation`)
        .set(bearer(client))
        .send({ note });
      expect(r.status).toBe(201);
    }
    expect(await noteMoyenne(taxi)).toBe(3.7);

    // EF-33 (5D) : le support masque la note de 2, puis appelle la même fonction.
    await pool.query('UPDATE evaluation SET masquee = true WHERE reservation_id = $1', [ids[2]]);
    const conn = await pool.connect();
    try {
      await recalculerNoteMoyenne(conn, taxi.chauffeurId);
    } finally {
      conn.release();
    }
    expect(await noteMoyenne(taxi)).toBe(4.5);

    await pool.query('UPDATE evaluation SET masquee = true WHERE reservation_id = ANY($1)', [ids]);
    const conn2 = await pool.connect();
    try {
      await recalculerNoteMoyenne(conn2, taxi.chauffeurId);
    } finally {
      conn2.release();
    }
    expect(await noteMoyenne(taxi)).toBeNull();
  });

  it('droits et validation : autre client 404, chauffeur 403, note hors 1..5 400', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client, autre] = await fx.clients(2);
    const id = await courseTerminee(client, taxi);
    const url = `/reservations/${id}/evaluation`;
    expect((await http().post(url).set(bearer(autre)).send({ note: 3 })).status).toBe(404);
    expect((await http().post(url).set(bearer(taxi.chauffeur)).send({ note: 3 })).status).toBe(403);
    for (const note of [0, 6, 3.5, '4']) {
      expect((await http().post(url).set(bearer(client)).send({ note })).status).toBe(400);
    }
  });
});

describe('A2 : signalement du chauffeur (EF-12)', () => {
  it("refuse avant l'acceptation, accepte ensuite (même après annulation), une seule fois", async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const { id } = await demander(client, taxi);
    const url = `/reservations/${id}/signalement`;
    const tot = await http().post(url).set(bearer(client)).send({ motif: 'COMPORTEMENT' });
    expect(tot.status).toBe(409);

    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    expect((await action(client, id, 'annuler')).status).toBe(200);
    const r = await http().post(url).set(bearer(client)).send({ motif: 'ABSENT_AU_RENDEZ_VOUS' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ motif: 'ABSENT_AU_RENDEZ_VOUS', statut: 'OUVERT' });

    const s = await pool.query<{ chauffeur_id: string; auteur_id: string }>(
      'SELECT chauffeur_id, auteur_id FROM signalement WHERE reservation_id = $1',
      [id],
    );
    expect(s.rows).toEqual([{ chauffeur_id: taxi.chauffeurId, auteur_id: client.id }]);

    const encore = await http().post(url).set(bearer(client)).send({ motif: 'AUTRE' });
    expect(encore.status).toBe(409);
    expect(encore.body.message).toBe('Vous avez déjà signalé cette course');
  });

  it('droits et validation : autre client 404, chauffeur 403, motif inconnu 400', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client, autre] = await fx.clients(2);
    const id = await courseTerminee(client, taxi);
    const url = `/reservations/${id}/signalement`;
    expect((await http().post(url).set(bearer(autre)).send({ motif: 'AUTRE' })).status).toBe(404);
    expect(
      (await http().post(url).set(bearer(taxi.chauffeur)).send({ motif: 'AUTRE' })).status,
    ).toBe(403);
    expect((await http().post(url).set(bearer(client)).send({ motif: 'injure' })).status).toBe(400);
  });
});

describe('A5 : « Je descends ici » (RM-17)', () => {
  /** Taxi connecté, client à bord, taxi à l'abscisse m et à la vitesse donnée. */
  async function aBord(m: number, vitesse: number) {
    const taxi = await fx.taxi(LIGNE);
    const ws = await connecter(taxi.chauffeur);
    await position(ws, taxi, 300);
    const [client] = await fx.clients(1);
    const { id } = await demander(client, taxi, 2);
    expect((await action(taxi.chauffeur, id, 'accepter')).status).toBe(200);
    await position(ws, taxi, 900);
    expect((await action(taxi.chauffeur, id, 'prise-en-charge')).status).toBe(200);
    await position(ws, taxi, m, vitesse);
    expect(await etat(id)).toBe('A_BORD');
    return { taxi, ws, client, id };
  }

  const changer = (c: Compte, id: string) =>
    http().patch(`/reservations/${id}/point-depose`).set(bearer(c));

  it('refusé hors À bord (409), à un autre client (404) et au chauffeur (403)', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client, autre] = await fx.clients(2);
    const { id } = await demander(client, taxi);
    const r = await changer(client, id);
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Vous pourrez choisir votre arrêt une fois à bord');
    expect((await changer(autre, id)).status).toBe(404);
    expect((await changer(taxi.chauffeur, id)).status).toBe(403);
  });

  it('refusé si la position du taxi a plus de position_non_a_jour_s (409)', async () => {
    const { taxi, client, id } = await aBord(3000, 36);
    const t = Date.now() - 25_000;
    await redis.hset(cleTaxi(taxi.serviceId), 'last_seen', t);
    await redis.zadd(CLE_TAXIS_VUS, t, taxi.serviceId);
    const r = await changer(client, id);
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Position du taxi non à jour, réessayez');
  });

  it('projette la dernière position sur le tracé, puis la détection termine la course', async () => {
    const { taxi, ws, client, id } = await aBord(3000, 36);
    const prix = (await http().get(`/reservations/${id}`).set(bearer(client))).body.montantDh;
    expect(prix).toBeGreaterThan(0);
    const r = await changer(client, id);
    expect(r.status).toBe(200);
    expect(r.body.etat).toBe('A_BORD');
    // RM-23 : descendre avant le point prévu ne change pas le prix.
    expect(r.body).toMatchObject({ montantDh: prix, montantDuDh: prix });
    expect(Math.abs(r.body.abscisseDeposeM - 3000)).toBeLessThanOrEqual(5);

    const g = await pool.query<{ d: number; tol: number }>(
      `SELECT ST_Distance(r.point_depose::geography, l.trace::geography) AS d,
              r.tolerance_depose_m AS tol
         FROM reservation r JOIN ligne l ON l.id = $2 WHERE r.id = $1`,
      [id, ligneId],
    );
    expect(g.rows[0].d).toBeLessThan(1);
    // depose_distance_m (100) + 10 s à 36 km/h (100 m).
    expect(g.rows[0].tol).toBe(200);

    // Le taxi s'arrête 150 m plus loin : hors des 100 m ordinaires, dans la tolérance.
    await position(ws, taxi, 3150, 3);
    expect(await etat(id)).toBe('TERMINEE');
    const fin = await http().get(`/reservations/${id}`).set(bearer(client));
    expect(fin.body).toMatchObject({ montantDh: prix, montantDuDh: prix });
    expect(await fx.compteurs(taxi.serviceId)).toMatchObject({
      places_occupees: 0,
      places_reservees: 0,
    });
    const t = await pool.query<{ acteur: string }>(
      `SELECT acteur FROM transition_etat WHERE reservation_id = $1 AND vers = 'TERMINEE'`,
      [id],
    );
    expect(t.rows).toEqual([{ acteur: 'SYSTEME' }]);
  });

  it('au-delà de la tolérance, la course reste À bord (repli : DÉPOSÉ du chauffeur)', async () => {
    const { taxi, ws, client, id } = await aBord(3000, 0);
    expect((await changer(client, id)).status).toBe(200);
    await position(ws, taxi, 3250, 3);
    expect(await etat(id)).toBe('A_BORD');
    expect((await action(taxi.chauffeur, id, 'depose')).status).toBe(200);
    expect(await etat(id)).toBe('TERMINEE');
  });

  it('ne projette pas en amont de la prise en charge (ST_LineSubstring)', async () => {
    const { client, id } = await aBord(950, 0);
    const r = await changer(client, id);
    expect(r.status).toBe(200);
    expect(r.body.abscisseDeposeM).toBeGreaterThanOrEqual(r.body.abscissePecM);
  });
});

// Garde le cache des seuils cohérent si un autre fichier de test les modifie.
afterEach(() => app.get(ParametresService).invalider());
