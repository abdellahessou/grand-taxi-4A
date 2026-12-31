import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import type { CarteEnDirect, TaxiCarte } from '../../src/backoffice/carte.service';
import { cleTaxi } from '../../src/etat-taxi/etat-taxi.store';
import { ParametresService } from '../../src/parametres/parametres.service';
import { REDIS } from '../../src/redis/redis.module';
import { Compte, Fixtures, Taxi } from '../support/fixtures';
import { connecte, envoyerPosition, ouvrir } from '../support/socket-test';

/*
 * Partie 6-D, carte en direct (EF-70) : GET /admin/taxis contre PostgreSQL et Redis réels. Les
 * positions passent par le WebSocket du chauffeur, comme en service.
 */

const LIGNE = 'Agdal → Hay Riad';
/** Environ 1,1 km au nord : hors du corridor de 400 m. */
const HORS_TRACE = 0.01;

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let url: string;
let admin: Compte;
const sockets: Socket[] = [];

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });

async function carte(): Promise<CarteEnDirect> {
  const r = await http().get('/admin/taxis').set(bearer(admin));
  expect(r.status).toBe(200);
  return r.body as CarteEnDirect;
}

async function vu(taxi: Taxi): Promise<TaxiCarte> {
  const t = (await carte()).taxis.find((x) => x.serviceId === taxi.serviceId);
  if (!t) throw new Error('taxi absent de la carte');
  return t;
}

/** Taxi qui a quitté la station et envoyé une position sur sa ligne. */
async function enService(occupees = 0): Promise<{ taxi: Taxi; ws: Socket }> {
  const taxi = await fx.taxi(LIGNE, occupees);
  await pool.query('UPDATE service_taxi SET a_la_station = false WHERE id = $1', [taxi.serviceId]);
  const ws = ouvrir(url, taxi.chauffeur);
  sockets.push(ws);
  await connecte(ws);
  await envoyerPosition(ws, pool, redis, taxi, 900);
  return { taxi, ws };
}

/** Le taxi quitte sa ligne et y reste plus longtemps que deviation_s. */
async function devier(taxi: Taxi, ws: Socket): Promise<void> {
  await envoyerPosition(ws, pool, redis, taxi, 950, HORS_TRACE);
  const depuis = await redis.hget(cleTaxi(taxi.serviceId), 'hors_trace_depuis');
  const { deviation_s } = await app.get(ParametresService).seuils();
  await redis.hset(
    cleTaxi(taxi.serviceId),
    'hors_trace_depuis',
    Number(depuis) - deviation_s * 1000,
  );
  await envoyerPosition(ws, pool, redis, taxi, 960, HORS_TRACE);
}

const vieillir = (taxi: Taxi, ageS: number) =>
  redis.hset(cleTaxi(taxi.serviceId), 'last_seen', Date.now() - ageS * 1000);

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
  admin = await fx.compte('ADMIN');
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

describe('GET /admin/taxis : droits d’accès', () => {
  it('401 sans jeton ; 403 pour le client, le chauffeur et le support', async () => {
    expect((await http().get('/admin/taxis')).status).toBe(401);
    for (const role of ['CLIENT', 'CHAUFFEUR', 'SUPPORT'] as const) {
      const r = await http()
        .get('/admin/taxis')
        .set(bearer(await fx.compte(role)));
      expect(r.status).toBe(403);
    }
  });

  it('ne dit rien du chauffeur ni de l’immatriculation (loi 09-08)', async () => {
    const { taxi } = await enService();
    const t = await vu(taxi);
    expect(Object.keys(t).sort()).toEqual(
      [
        'serviceId',
        'numeroTaxi',
        'ligneId',
        'ligneNom',
        'capacite',
        'placesLibres',
        'etat',
        'etats',
        'position',
        'agePositionS',
        'retireDeLaRecherche',
      ].sort(),
    );
    const secrets = await pool.query<{ telephone: string; immatriculation: string }>(
      `SELECT u.telephone, v.immatriculation FROM utilisateur u, vehicule v
        WHERE u.id = $1 AND v.id = $2`,
      [taxi.chauffeur.id, taxi.vehiculeId],
    );
    const corps = JSON.stringify(await carte());
    expect(corps).not.toContain(secrets.rows[0].telephone);
    expect(corps).not.toContain(secrets.rows[0].immatriculation);
    expect(corps).not.toContain(taxi.chauffeurId);
    expect(corps).not.toContain(taxi.chauffeur.id);
  });
});

describe('GET /admin/taxis : états', () => {
  it('en route, avec ligne, places libres, position et ancienneté', async () => {
    const { taxi } = await enService(2);
    const t = await vu(taxi);
    expect(t).toMatchObject({
      numeroTaxi: '999',
      ligneId: taxi.ligneId,
      ligneNom: LIGNE,
      capacite: 6,
      placesLibres: 4,
      etat: 'EN_ROUTE',
      etats: ['EN_ROUTE'],
      retireDeLaRecherche: false,
    });
    expect(t.agePositionS).toBeLessThanOrEqual(2);
    expect(t.position!.lat).toBeCloseTo(33.99, 0);
  });

  it('à la station, puis plein', async () => {
    const station = await enService();
    await pool.query('UPDATE service_taxi SET a_la_station = true WHERE id = $1', [
      station.taxi.serviceId,
    ]);
    expect((await vu(station.taxi)).etats).toEqual(['A_LA_STATION']);
    const plein = await enService(6);
    expect(await vu(plein.taxi)).toMatchObject({ placesLibres: 0, etats: ['PLEIN'] });
  });

  it('plein ET en déviation : la déviation passe devant, la fiche garde les deux', async () => {
    const { taxi, ws } = await enService(6);
    expect((await vu(taxi)).etats).toEqual(['PLEIN']);
    await devier(taxi, ws);
    expect(await vu(taxi)).toMatchObject({
      etat: 'EN_DEVIATION',
      etats: ['EN_DEVIATION', 'PLEIN'],
      placesLibres: 0,
    });
    // Retour sur la ligne : il n'est plus que plein.
    await envoyerPosition(ws, pool, redis, taxi, 1000);
    expect((await vu(taxi)).etats).toEqual(['PLEIN']);
  });

  it('position non à jour, puis retiré de la recherche', async () => {
    const { taxi } = await enService();
    await vieillir(taxi, 25);
    expect(await vu(taxi)).toMatchObject({
      etats: ['NON_A_JOUR'],
      agePositionS: 25,
      retireDeLaRecherche: false,
    });
    await vieillir(taxi, 65);
    expect(await vu(taxi)).toMatchObject({ agePositionS: 65, retireDeLaRecherche: true });
  });

  it('sans aucune position : présent, sans coordonnées', async () => {
    const taxi = await fx.taxi(LIGNE, 0, 6, true);
    expect(await vu(taxi)).toMatchObject({
      position: null,
      agePositionS: null,
      etats: ['NON_A_JOUR', 'A_LA_STATION'],
      retireDeLaRecherche: true,
    });
  });

  it('un service terminé disparaît de la carte', async () => {
    const { taxi } = await enService();
    await pool.query('UPDATE service_taxi SET fin = now() WHERE id = $1', [taxi.serviceId]);
    expect((await carte()).taxis.map((t) => t.serviceId)).not.toContain(taxi.serviceId);
  });
});

describe('GET /admin/taxis : lecture', () => {
  it('les seuils viennent de parametre et changent l’état', async () => {
    const { taxi } = await enService();
    await vieillir(taxi, 25);
    const avant = await carte();
    expect(avant.seuils).toEqual({ nonAJourS: 20, retraitS: 60, deviationS: 30 });
    const fixer = async (v: string) => {
      await pool.query(`UPDATE parametre SET valeur = $1 WHERE cle = 'position_non_a_jour_s'`, [v]);
      app.get(ParametresService).invalider();
    };
    try {
      await fixer('40');
      expect((await carte()).seuils.nonAJourS).toBe(40);
      expect((await vu(taxi)).etats).toEqual(['EN_ROUTE']);
    } finally {
      await fixer('20');
    }
  });

  it('toutes les positions sont lues en une seule requête groupée', async () => {
    await enService();
    await enService();
    const pipeline = jest.spyOn(redis, 'pipeline');
    const hgetall = jest.spyOn(redis, 'hgetall');
    const { taxis } = await carte();
    expect(taxis.length).toBeGreaterThanOrEqual(2);
    expect(pipeline).toHaveBeenCalledTimes(1);
    expect(hgetall).not.toHaveBeenCalled();
    pipeline.mockRestore();
    hgetall.mockRestore();
  });
});
