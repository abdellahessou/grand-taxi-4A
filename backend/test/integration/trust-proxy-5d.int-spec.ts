import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';

/*
 * 5D : limite de 5 requêtes par minute sur /auth (D9a), derrière nginx. Le vrai garde
 * ThrottlerGuard tourne ici (les autres fichiers le neutralisent). Chaque application a son
 * propre compteur en mémoire. POST /auth/rafraichir avec un jeton bidon répond 401 sans
 * toucher la base : seule la 6e requête d'une même adresse doit répondre 429.
 */

async function demarrer(trustProxy: string | undefined): Promise<INestApplication> {
  const avant = process.env.TRUST_PROXY;
  if (trustProxy === undefined) delete process.env.TRUST_PROXY;
  else process.env.TRUST_PROXY = trustProxy;
  try {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = module.createNestApplication();
    configurerApp(app);
    await app.init();
    return app;
  } finally {
    if (avant === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = avant;
  }
}

const essai = (app: INestApplication, xff: string) =>
  request(app.getHttpServer())
    .post('/auth/rafraichir')
    .set('X-Forwarded-For', xff)
    .send({ refreshToken: 'jeton-bidon' })
    .then((r) => r.status);

async function cinqFois(app: INestApplication, xff: string) {
  for (let i = 0; i < 5; i++) expect(await essai(app, xff)).toBe(401);
}

describe('sans TRUST_PROXY (API appelée directement)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await demarrer(undefined);
  });
  afterAll(() => app.close());

  it('un X-Forwarded-For inventé est ignoré : la limite reste celle de la connexion', async () => {
    await cinqFois(app, '203.0.113.1');
    expect(await essai(app, '203.0.113.2')).toBe(429);
  });
});

describe('avec TRUST_PROXY=1 (derrière nginx)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await demarrer('1');
  });
  afterAll(() => app.close());

  it('deux adresses différentes ont chacune leur limite de 5 par minute', async () => {
    await cinqFois(app, '203.0.113.10');
    expect(await essai(app, '203.0.113.10')).toBe(429);
    await cinqFois(app, '203.0.113.11');
    expect(await essai(app, '203.0.113.11')).toBe(429);
  });

  it("seule l'adresse ajoutée par nginx compte, pas celle que le client a mise devant", async () => {
    // nginx ajoute l'adresse réelle à droite ; le client a inventé celle de gauche.
    await cinqFois(app, '198.51.100.1, 203.0.113.20');
    expect(await essai(app, '198.51.100.2, 203.0.113.20')).toBe(429);
  });
});
