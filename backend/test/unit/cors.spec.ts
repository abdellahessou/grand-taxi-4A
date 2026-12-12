import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { WebSocketGateway } from '@nestjs/websockets';
import request from 'supertest';
import { configurerApp } from '../../src/app.setup';
import { lireOriginesCors } from '../../src/config/cors';

/*
 * 5A (D5) : CORS_ORIGINES pilote le REST et socket.io. Le test monte une application minimale
 * avec configurerApp (le même réglage que main.ts), sans base ni Redis. La passerelle de test
 * déclare volontairement cors: { origin: '*' } : l'adaptateur doit l'ignorer.
 */

@Controller('essai')
class EssaiController {
  @Get()
  lire() {
    return { ok: true };
  }
}

@WebSocketGateway({ cors: { origin: '*' } })
class EssaiGateway {}

const NAVIGATEUR = 'http://localhost:5555';
const AUTRE = 'http://evil.example';
const POLLING = '/socket.io/?EIO=4&transport=polling';

async function creerApp(corsOrigines: string[]): Promise<INestApplication> {
  const module = await Test.createTestingModule({
    controllers: [EssaiController],
    providers: [
      EssaiGateway,
      { provide: ConfigService, useValue: new ConfigService({ corsOrigines }) },
    ],
  }).compile();
  const app = module.createNestApplication({ logger: false });
  configurerApp(app);
  await app.init();
  return app;
}

describe('lireOriginesCors', () => {
  it('renvoie une liste vide pour une variable vide ou absente', () => {
    expect(lireOriginesCors(undefined)).toEqual([]);
    expect(lireOriginesCors('')).toEqual([]);
    expect(lireOriginesCors('   ')).toEqual([]);
  });

  it('découpe, nettoie et dédoublonne les origines', () => {
    expect(
      lireOriginesCors(' http://localhost:5555 ,https://bo.exemple.ma,http://localhost:5555'),
    ).toEqual(['http://localhost:5555', 'https://bo.exemple.ma']);
  });

  it('refuse le joker, un chemin, un / final ou une origine sans schéma', () => {
    for (const v of [
      '*',
      'http://localhost:5555/',
      'http://a.ma/chemin',
      'localhost:5555',
      'ftp://a.ma',
    ]) {
      expect(() => lireOriginesCors(v)).toThrow(/CORS_ORIGINES invalide/);
    }
  });
});

describe('CORS désactivé quand CORS_ORIGINES est vide', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await creerApp(lireOriginesCors(''));
  });
  afterAll(() => app.close());

  it("REST : aucun en-tête Access-Control-Allow-Origin, même pour une requête d'un navigateur", async () => {
    const r = await request(app.getHttpServer()).get('/essai').set('Origin', NAVIGATEUR);
    expect(r.status).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('REST : la requête préalable OPTIONS ne reçoit aucune autorisation', async () => {
    const r = await request(app.getHttpServer())
      .options('/essai')
      .set('Origin', NAVIGATEUR)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization');
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
    expect(r.headers['access-control-allow-headers']).toBeUndefined();
  });

  it("socket.io : la poignée de main n'a pas d'en-tête CORS, malgré cors: '*' dans le décorateur", async () => {
    const r = await request(app.getHttpServer()).get(POLLING).set('Origin', NAVIGATEUR);
    expect(r.status).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('CORS activé pour les origines de CORS_ORIGINES', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await creerApp(lireOriginesCors(NAVIGATEUR));
  });
  afterAll(() => app.close());

  it("REST : autorise l'origine listée et elle seule", async () => {
    const ok = await request(app.getHttpServer()).get('/essai').set('Origin', NAVIGATEUR);
    expect(ok.headers['access-control-allow-origin']).toBe(NAVIGATEUR);
    const refus = await request(app.getHttpServer()).get('/essai').set('Origin', AUTRE);
    expect(refus.headers['access-control-allow-origin']).toBeUndefined();
  });

  it("REST : la requête préalable autorise l'en-tête Authorization", async () => {
    const r = await request(app.getHttpServer())
      .options('/essai')
      .set('Origin', NAVIGATEUR)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(r.status).toBe(204);
    expect(r.headers['access-control-allow-origin']).toBe(NAVIGATEUR);
    expect(r.headers['access-control-allow-headers']).toMatch(/Authorization/i);
  });

  it("socket.io : autorise l'origine listée et elle seule", async () => {
    const ok = await request(app.getHttpServer()).get(POLLING).set('Origin', NAVIGATEUR);
    expect(ok.headers['access-control-allow-origin']).toBe(NAVIGATEUR);
    const refus = await request(app.getHttpServer()).get(POLLING).set('Origin', AUTRE);
    expect(refus.headers['access-control-allow-origin']).toBeUndefined();
  });
});
