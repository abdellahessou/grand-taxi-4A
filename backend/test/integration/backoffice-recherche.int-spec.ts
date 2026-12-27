import { randomInt } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { REDIS } from '../../src/redis/redis.module';
import { Compte, Fixtures } from '../support/fixtures';

/*
 * Recherche, filtres et compteurs du back-office, contre PostgreSQL réel : ils sont calculés
 * dans l'API parce que les listes sont limitées (50 comptes, 200 signalements ou évaluations).
 */

const LIGNE = 'Agdal → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let admin: Compte;
let support: Compte;

const lire = (c: Compte, route: string, query: Record<string, unknown> = {}) =>
  request(app.getHttpServer())
    .get(route)
    .query(query)
    .set({ Authorization: `Bearer ${c.jeton}` });

const nommer = (c: Compte, prenom: string | null, nom: string | null) =>
  pool.query('UPDATE utilisateur SET prenom = $2, nom = $3 WHERE id = $1', [c.id, prenom, nom]);

const ids = (corps: { id: string }[]) => corps.map((x) => x.id).sort();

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
});

afterAll(async () => {
  try {
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('comptes : recherche, filtres et compteurs (EF-32)', () => {
  /** Nom propre à ce passage : la base de test peut contenir d'autres comptes. */
  const marque = `Zz${String.fromCharCode(...Array.from({ length: 8 }, () => 97 + randomInt(26)))}`;
  let helene: Compte;
  let omar: Compte;
  let chauffeur: Compte;

  beforeAll(async () => {
    [helene, omar] = await fx.clients(2);
    const taxi = await fx.taxi(LIGNE);
    chauffeur = taxi.chauffeur;
    await nommer(helene, 'Hélène', `${marque} Çelik`);
    await nommer(omar, 'Omar', `${marque}%50_a`);
    await nommer(chauffeur, 'Karim', marque);
    await pool.query('UPDATE utilisateur SET suspendu = true WHERE id = $1', [omar.id]);
    await pool.query('UPDATE chauffeur SET cin = $2 WHERE id = $1', [
      taxi.chauffeurId,
      `ZT${String(randomInt(1_000_000)).padStart(6, '0')}`,
    ]);
  });

  const chercher = (q: Record<string, unknown>, c = support) => lire(c, '/admin/utilisateurs', q);
  const compter = (q: Record<string, unknown>, c = support) =>
    lire(c, '/admin/utilisateurs/compteurs', q);

  it('cherche par nom sans tenir compte des accents, des majuscules ni de l’ordre', async () => {
    for (const nom of [
      `helene ${marque}`,
      `HÉLÈNE  ${marque.toUpperCase()} celik`,
      `${marque} çelik hélène`,
    ]) {
      const r = await chercher({ nom });
      expect(r.status).toBe(200);
      expect(ids(r.body)).toEqual([helene.id]);
    }
  });

  it('% et _ tapés par l’utilisateur sont du texte', async () => {
    expect(ids((await chercher({ nom: `${marque}%` })).body)).toEqual([omar.id]);
    expect(ids((await chercher({ nom: '%50_a', role: 'CLIENT' })).body)).toContain(omar.id);
    expect((await chercher({ nom: `${marque}_` })).body).toEqual([]);
    expect((await chercher({ nom: `${marque}\\` })).body).toEqual([]);
    // Une tentative d'injection n'est qu'un nom que personne ne porte.
    const injection = await chercher({ nom: "' OR 1=1 --" });
    expect(injection.status).toBe(200);
    expect(injection.body).toEqual([]);
  });

  it('trouve un numéro tapé sous sa forme nationale', async () => {
    const { rows } = await pool.query<{ telephone: string }>(
      'SELECT telephone FROM utilisateur WHERE id = $1',
      [helene.id],
    );
    const national = rows[0].telephone.replace('+212', '0');
    expect(ids((await chercher({ telephone: national })).body)).toEqual([helene.id]);
  });

  it('filtre les suspendus et les actifs ; les compteurs suivent les autres filtres', async () => {
    const tous = [helene.id, omar.id, chauffeur.id].sort();
    expect(ids((await chercher({ nom: marque })).body)).toEqual(tous);
    expect(ids((await chercher({ nom: marque, suspendu: 'true' })).body)).toEqual([omar.id]);
    expect(ids((await chercher({ nom: marque, suspendu: 'false', role: 'CLIENT' })).body)).toEqual([
      helene.id,
    ]);
    expect((await compter({ nom: marque })).body).toEqual({ total: 3, actifs: 2, suspendus: 1 });
    expect((await compter({ nom: marque, role: 'CHAUFFEUR' })).body).toEqual({
      total: 1,
      actifs: 1,
      suspendus: 0,
    });
  });

  it('compte au-delà des 50 comptes affichés', async () => {
    const foule = `${marque}foule`;
    await pool.query(
      `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role, nom)
       SELECT '+2127' || lpad((($2::bigint + i) % 100000000)::text, 8, '0'), 'x', 'CLIENT', $1
         FROM generate_series(1, 60) i`,
      [foule, randomInt(100_000_000)],
    );
    try {
      expect((await chercher({ nom: foule })).body).toHaveLength(50);
      expect((await compter({ nom: foule })).body.total).toBe(60);
    } finally {
      await pool.query('DELETE FROM utilisateur WHERE nom = $1', [foule]);
    }
  });

  it('droits : CIN masqué pour le SUPPORT, refus pour CLIENT, CHAUFFEUR et sans jeton', async () => {
    const vuSupport = (await chercher({ nom: marque, role: 'CHAUFFEUR' })).body[0];
    const vuAdmin = (await chercher({ nom: marque, role: 'CHAUFFEUR' }, admin)).body[0];
    expect(vuAdmin.cin).toMatch(/^ZT\d{6}$/);
    expect(vuSupport.cin).toBe(`${vuAdmin.cin.slice(0, 4)}****`);
    for (const route of ['/admin/utilisateurs', '/admin/utilisateurs/compteurs']) {
      expect((await lire(helene, route)).status).toBe(403);
      expect((await lire(chauffeur, route)).status).toBe(403);
      expect((await request(app.getHttpServer()).get(route)).status).toBe(401);
    }
  });

  it('refuse un filtre invalide ou inconnu (400)', async () => {
    expect((await chercher({ suspendu: 'oui' })).status).toBe(400);
    expect((await chercher({ role: 'ROOT' })).status).toBe(400);
    expect((await chercher({ nom: 'x'.repeat(121) })).status).toBe(400);
    expect((await compter({ suspendu: 'true' })).status).toBe(400);
  });
});

describe('signalements : noms et compteurs (EF-31)', () => {
  type Personne = { id: string; prenom: string | null; nom: string | null };
  type Ligne = { id: string; statut: string; auteur: Personne; chauffeur: Personne };
  let client: Compte;
  let taxi: Awaited<ReturnType<Fixtures['taxi']>>;
  let id: string;

  const compter = async () =>
    (await lire(support, '/admin/signalements/compteurs')).body as Record<string, number>;

  beforeAll(async () => {
    [client] = await fx.clients(1);
    taxi = await fx.taxi(LIGNE);
    await nommer(client, 'Nadia', 'Tazi');
    await nommer(taxi.chauffeur, null, null);
    await pool.query('UPDATE chauffeur SET cin = $2 WHERE id = $1', [
      taxi.chauffeurId,
      `ZS${String(randomInt(1_000_000)).padStart(6, '0')}`,
    ]);
  });

  // Signalement créé sans course : le nettoyage commun ne le connaît pas.
  afterAll(() => pool.query('DELETE FROM signalement WHERE chauffeur_id = $1', [taxi.chauffeurId]));

  it('les compteurs suivent un signalement, de son envoi à son classement', async () => {
    const avant = await compter();
    const r = await pool.query<{ id: string }>(
      `INSERT INTO signalement (auteur_id, chauffeur_id, motif) VALUES ($1, $2, 'AUTRE') RETURNING id`,
      [client.id, taxi.chauffeurId],
    );
    id = r.rows[0].id;
    expect(await compter()).toEqual({
      ...avant,
      total: avant.total + 1,
      OUVERT: avant.OUVERT + 1,
    });
    await request(app.getHttpServer())
      .patch(`/admin/signalements/${id}`)
      .set({ Authorization: `Bearer ${support.jeton}` })
      .send({ statut: 'CLASSE' })
      .expect(200);
    expect(await compter()).toEqual({
      ...avant,
      total: avant.total + 1,
      CLASSE: avant.CLASSE + 1,
    });
  });

  it('donne prénom et nom, vides pour un compte sans nom, et jamais le CIN', async () => {
    for (const compte of [support, admin]) {
      const r = await lire(compte, '/admin/signalements', { statut: 'CLASSE' });
      const s = (r.body as Ligne[]).find((x) => x.id === id)!;
      expect(s.auteur).toMatchObject({ id: client.id, prenom: 'Nadia', nom: 'Tazi' });
      expect(s.chauffeur).toMatchObject({ id: taxi.chauffeur.id, prenom: null, nom: null });
      expect(JSON.stringify(s)).not.toMatch(/cin|ZS\d{6}/);
    }
  });

  it('droits : refus pour CLIENT, CHAUFFEUR et sans jeton', async () => {
    for (const route of ['/admin/signalements', '/admin/signalements/compteurs']) {
      expect((await lire(client, route)).status).toBe(403);
      expect((await lire(taxi.chauffeur, route)).status).toBe(403);
      expect((await request(app.getHttpServer()).get(route)).status).toBe(401);
    }
  });
});
