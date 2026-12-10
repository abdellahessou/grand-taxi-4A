import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { REDIS } from '../../src/redis/redis.module';
import { tourDernierePlace } from '../support/enf01';
import { Fixtures } from '../support/fixtures';

/*
 * ENF-01 tel qu'écrit dans le CDC : « 0 surréservation sur 100 essais où 50 clients visent
 * en même temps la dernière place ». Lancé par npm run test:concurrence.
 * ENF01_ESSAIS et ENF01_CLIENTS permettent de changer les volumes (100 et 50 par défaut).
 */

const ESSAIS = Number(process.env.ENF01_ESSAIS ?? 100);
const CLIENTS = Number(process.env.ENF01_CLIENTS ?? 50);

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.listen(0, '127.0.0.1');
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
});

afterAll(async () => {
  try {
    if (fx) await fx.nettoyer(redis);
  } finally {
    // Ferme l'application même si le nettoyage échoue : sinon les minuteries d'expiration
    // et les connexions empêchent Jest de se terminer.
    await app?.close();
    await pool?.end();
  }
});

it(`ENF-01 : ${ESSAIS} essais de ${CLIENTS} clients simultanés sur la dernière place`, async () => {
  const url = await app.getUrl();
  const taxi = await fx.taxi('Agdal → Hay Riad');
  const clients = await fx.clients(CLIENTS);
  const points = await fx.points(taxi.ligneId);

  let surreservations = 0;
  let essaisEnErreur = 0;
  const debut = Date.now();
  for (let i = 1; i <= ESSAIS; i++) {
    const r = await tourDernierePlace(url, pool, redis, taxi, clients, points);
    surreservations += r.surreservations;
    const correct =
      r.crees === 1 && r.refus409 === CLIENTS - 1 && r.autres.length === 0 && r.compteursCoherents;
    if (!correct) {
      essaisEnErreur++;
      process.stdout.write(`  essai ${i} : ${JSON.stringify(r)}\n`);
    }
    if (i % 10 === 0) {
      process.stdout.write(
        `  ${i}/${ESSAIS} essais, surréservations cumulées : ${surreservations}\n`,
      );
    }
  }
  const duree = ((Date.now() - debut) / 1000).toFixed(1);
  process.stdout.write(
    `\nENF-01 : ${ESSAIS} essais x ${CLIENTS} clients en ${duree} s\n` +
      `  surréservations : ${surreservations} (attendu : 0)\n` +
      `  essais incorrects : ${essaisEnErreur} (attendu : 0)\n\n`,
  );
  expect(surreservations).toBe(0);
  expect(essaisEnErreur).toBe(0);
});
