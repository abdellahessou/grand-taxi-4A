import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { JournalNotificateur, Notificateur } from '../../src/notifications/notificateur';
import { Sms, SmsJournal } from '../../src/sms/sms';
import { REDIS } from '../../src/redis/redis.module';
import { Compte, Fixtures, Points } from '../support/fixtures';

/*
 * Partie 5E contre PostgreSQL et Redis réels. Sans FIREBASE_IDENTIFIANTS, l'API garde le
 * journal : on y lit ce qui partirait vers FCM (contenu, canal, échéance, regroupement).
 */

const LIGNE = 'Agdal → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let points: Points;
let journal: JournalNotificateur;

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });

async function enregistrer(c: Compte): Promise<string> {
  const jetonFcm = `fcm:${randomUUID()}-_x`;
  const r = await http()
    .post('/appareils')
    .set(bearer(c))
    .send({ jetonFcm, plateforme: 'android' });
  expect(r.status).toBe(201);
  return jetonFcm;
}

const supprimer = (c: Compte, jeton: string) =>
  http()
    .delete(`/appareils/${encodeURIComponent(jeton)}`)
    .set(bearer(c));

async function compter(jeton: string): Promise<number> {
  const r = await pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM appareil_notification WHERE jeton_fcm = $1',
    [jeton],
  );
  return r.rows[0].n;
}

async function attendre(condition: () => boolean, delaiMs = 5000): Promise<void> {
  const fin = Date.now() + delaiMs;
  while (!condition()) {
    if (Date.now() > fin) throw new Error('Délai dépassé');
    await new Promise((ok) => setTimeout(ok, 50));
  }
}

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.init();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
  points = await fx.points(await fx.ligneId(LIGNE));
  journal = app.get(JournalNotificateur);
});

afterAll(async () => {
  try {
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('adaptateurs des tests (6-A)', () => {
  it('utilise le journal, jamais FCM ni un vrai SMS, même si le .env remplit FIREBASE_IDENTIFIANTS', () => {
    // Forcé à vide par test/support/env-test.ts, avant le .env.
    expect(process.env.FIREBASE_IDENTIFIANTS).toBe('');
    expect(app.get(Notificateur)).toBeInstanceOf(JournalNotificateur);
    expect(app.get(Notificateur)).toBe(journal);
    expect(app.get(Sms)).toBeInstanceOf(SmsJournal);
  });
});

describe('DELETE /appareils/:jeton (déconnexion)', () => {
  it('le propriétaire retire son jeton (204), une seconde fois 404', async () => {
    const [client] = await fx.clients(1);
    const jeton = await enregistrer(client);
    expect((await supprimer(client, jeton)).status).toBe(204);
    expect(await compter(jeton)).toBe(0);
    expect((await supprimer(client, jeton)).status).toBe(404);
  });

  it('un autre compte ne peut pas retirer le jeton (404) ; ADMIN 403 ; sans jeton 401', async () => {
    const [proprietaire, autre] = await fx.clients(2);
    const jeton = await enregistrer(proprietaire);
    expect((await supprimer(autre, jeton)).status).toBe(404);
    expect(await compter(jeton)).toBe(1);
    const admin = await fx.compte('ADMIN');
    expect((await supprimer(admin, jeton)).status).toBe(403);
    expect((await http().delete(`/appareils/${encodeURIComponent(jeton)}`)).status).toBe(401);
    expect(await compter(jeton)).toBe(1);
  });

  it('le chauffeur retire aussi le sien', async () => {
    const taxi = await fx.taxi(LIGNE);
    const jeton = await enregistrer(taxi.chauffeur);
    expect((await supprimer(taxi.chauffeur, jeton)).status).toBe(204);
  });
});

describe('contenu des notifications (5E)', () => {
  it('demande puis acceptation : numéro du taxi et état seulement, canal, échéance, regroupement', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const r = await http().post('/reservations').set(bearer(client)).send({
      serviceId: taxi.serviceId,
      nbPlaces: 1,
      priseEnCharge: points.pec,
      depose: points.depose,
      cleIdempotence: randomUUID(),
    });
    expect(r.status).toBe(201);
    const id = r.body.id as string;
    const numero = r.body.numeroTaxi as string;
    await attendre(() => journal.historique.some((n) => n.donnees.reservationId === id));
    expect(
      (await http().post(`/reservations/${id}/accepter`).set(bearer(taxi.chauffeur))).status,
    ).toBe(200);
    await attendre(
      () => journal.historique.filter((n) => n.donnees.reservationId === id).length >= 2,
    );

    const [demande, acceptee] = journal.historique.filter((n) => n.donnees.reservationId === id);
    expect(demande).toMatchObject({
      utilisateurId: taxi.chauffeur.id,
      titre: 'Nouvelle demande',
      corps: `Taxi n° ${numero} · Ouvrez l’app pour accepter ou refuser`,
      donnees: { reservationId: id, etat: 'DEMANDEE', numeroTaxi: numero },
      canal: 'demandes',
      regroupement: id,
      expireLe: r.body.expireLe,
    });
    expect(acceptee).toMatchObject({
      utilisateurId: client.id,
      titre: 'Demande acceptée',
      canal: 'reservations',
      regroupement: id,
    });
    expect(acceptee!.expireLe).toBeUndefined();

    const telephones = await pool.query<{ telephone: string }>(
      'SELECT telephone FROM utilisateur WHERE id = ANY($1)',
      [[client.id, taxi.chauffeur.id]],
    );
    for (const n of [demande!, acceptee!]) {
      const texte = JSON.stringify({ t: n.titre, c: n.corps, d: n.donnees });
      for (const { telephone } of telephones.rows) expect(texte).not.toContain(telephone);
      expect(texte).not.toContain(String(points.pec.lat));
      expect(texte).not.toContain(String(points.pec.lon));
    }
  });
});
