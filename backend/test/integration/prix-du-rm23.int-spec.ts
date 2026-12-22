import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { REDIS } from '../../src/redis/redis.module';
import { Etat, ETATS } from '../../src/reservations/etats';
import { Compte, Fixtures } from '../support/fixtures';

/*
 * RM-23 : le prix annoncé (montantDh) ne dépend pas de l'état ; le montant dû (montantDuDh)
 * vaut ce prix dès À bord, et 0 si le client n'est jamais monté. Un test par état, sur les deux
 * routes qui montrent des réservations passées : l'historique du client (EF-10) et le détail
 * d'un service du chauffeur (EF-58).
 *
 * L'état est posé en SQL : les transitions elles-mêmes sont testées ailleurs, et seul l'état
 * final compte ici.
 */

const LIGNE = 'Agdal → Hay Riad';

/** Écrit en toutes lettres, sans reprendre ETATS_PRIX_DU, pour que le test vérifie la règle. */
const PRIX_DU: Record<Etat, boolean> = {
  DEMANDEE: false,
  ACCEPTEE: false,
  EN_APPROCHE: false,
  A_BORD: true,
  TERMINEE: true,
  REFUSEE: false,
  ANNULEE: false,
  EXPIREE: false,
  NON_PRESENTE: false,
};

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });

/** Réserve 2 places, pose l'état et le trajet croisé, ferme le service, puis lit les deux routes. */
async function lireDansLetat(etat: Etat, trajetCroise = false) {
  const taxi = await fx.taxi(LIGNE);
  const [client] = await fx.clients(1);
  const pts = await fx.points(taxi.ligneId);
  const r = await http().post('/reservations').set(bearer(client)).send({
    serviceId: taxi.serviceId,
    nbPlaces: 2,
    priseEnCharge: pts.pec,
    depose: pts.depose,
    cleIdempotence: randomUUID(),
  });
  expect(r.status).toBe(201);
  await pool.query(
    `UPDATE reservation SET etat = $2::etat_reservation, trajet_croise = $3,
            motif_annulation = CASE WHEN $2::etat_reservation = 'ANNULEE' THEN 'CLIENT'::motif_annulation END
      WHERE id = $1`,
    [r.body.id, etat, trajetCroise],
  );
  await pool.query('UPDATE service_taxi SET fin = now(), places_reservees = 0 WHERE id = $1', [
    taxi.serviceId,
  ]);
  const h = await http().get('/reservations').set(bearer(client));
  const s = await http().get(`/services/${taxi.serviceId}`).set(bearer(taxi.chauffeur));
  expect([h.status, s.status]).toEqual([200, 200]);
  const prix = 2 * (r.body.tarifPlaceDh as number);
  expect(prix).toBeGreaterThan(0);
  return { prix, client: h.body[0], chauffeur: s.body.reservations[0] };
}

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.init();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
});

afterAll(async () => {
  try {
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('RM-23 : montant dû selon l’état', () => {
  it.each(ETATS)('%s', async (etat) => {
    const { prix, client, chauffeur } = await lireDansLetat(etat);
    const attendu = { etat, montantDh: prix, montantDuDh: PRIX_DU[etat] ? prix : 0 };
    expect(client).toMatchObject(attendu);
    expect(chauffeur).toMatchObject(attendu);
  });

  it('trajet croisé terminé : le prix entier est dû', async () => {
    const { prix, client, chauffeur } = await lireDansLetat('TERMINEE', true);
    const attendu = { trajetCroise: true, montantDh: prix, montantDuDh: prix };
    expect(client).toMatchObject(attendu);
    expect(chauffeur).toMatchObject(attendu);
  });
});
