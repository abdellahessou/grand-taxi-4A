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

describe('évaluations et annulations : noms, filtres et moyenne (EF-33, EF-34)', () => {
  type Ligne = { reservationId: string; note: number; masquee: boolean };
  let client: Compte;
  let autre: Compte;
  let taxi: Awaited<ReturnType<Fixtures['taxi']>>;
  let telephone: string;

  /** Course déjà finie, écrite directement en base : son déroulement est testé ailleurs. */
  async function course(c: Compte, etat: 'TERMINEE' | 'ANNULEE'): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO reservation (client_id, service_id, nb_places, etat, motif_annulation,
                                point_prise_en_charge, point_depose, abscisse_pec_m,
                                abscisse_depose_m, cle_idempotence, expire_le, tarif_place_dh,
                                tarif_nuit)
       VALUES ($1, $2, 1, $3::etat_reservation,
               CASE WHEN $3 = 'ANNULEE' THEN 'CLIENT'::motif_annulation END,
               ST_SetSRID(ST_MakePoint(-6.85, 33.99), 4326),
               ST_SetSRID(ST_MakePoint(-6.87, 33.97), 4326), 0, 1000, gen_random_uuid(), now(),
               5, false)
       RETURNING id`,
      [c.id, taxi.serviceId, etat],
    );
    return rows[0].id;
  }

  async function noter(c: Compte, note: number, masquee = false): Promise<string> {
    const id = await course(c, 'TERMINEE');
    await pool.query('INSERT INTO evaluation (reservation_id, note, masquee) VALUES ($1, $2, $3)', [
      id,
      note,
      masquee,
    ]);
    return id;
  }

  const lister = async (q: Record<string, unknown> = {}) =>
    (await lire(support, '/admin/evaluations', { telephone, ...q })).body as Ligne[];
  const resumer = async (q: Record<string, unknown> = {}) =>
    (await lire(support, '/admin/evaluations/resume', { telephone, ...q })).body;

  beforeAll(async () => {
    [client, autre] = await fx.clients(2);
    taxi = await fx.taxi(LIGNE);
    await nommer(client, 'Salma', 'Bennani');
    await nommer(autre, null, null);
    await nommer(taxi.chauffeur, 'Karim', 'Idrissi');
    await pool.query('UPDATE chauffeur SET cin = $2 WHERE id = $1', [
      taxi.chauffeurId,
      `ZE${String(randomInt(1_000_000)).padStart(6, '0')}`,
    ]);
    // Le téléphone du chauffeur, unique, isole les évaluations de ce passage.
    const r = await pool.query<{ telephone: string }>(
      'SELECT telephone FROM utilisateur WHERE id = $1',
      [taxi.chauffeur.id],
    );
    telephone = r.rows[0].telephone;
    await noter(client, 5);
    await noter(client, 4);
    await noter(autre, 4);
    await noter(autre, 1, true);
  });

  it('donne les noms, vides pour un compte sans nom, et jamais le CIN', async () => {
    for (const compte of [support, admin]) {
      const r = await lire(compte, '/admin/evaluations', { telephone });
      expect(r.status).toBe(200);
      expect(r.body.find((e: Ligne) => e.note === 5)).toMatchObject({
        clientPrenom: 'Salma',
        clientNom: 'Bennani',
        chauffeur: { prenom: 'Karim', nom: 'Idrissi' },
      });
      expect(r.body.find((e: Ligne) => e.note === 1)).toMatchObject({
        clientPrenom: null,
        clientNom: null,
      });
      expect(JSON.stringify(r.body)).not.toMatch(/cin|ZE\d{6}/);
    }
  });

  it('filtre par note, par état et par téléphone du client ou du chauffeur', async () => {
    const notes = (l: Ligne[]) => l.map((e) => e.note).sort();
    expect(notes(await lister())).toEqual([1, 4, 4, 5]);
    expect(notes(await lister({ note: 4 }))).toEqual([4, 4]);
    expect(notes(await lister({ masquee: 'true' }))).toEqual([1]);
    expect(notes(await lister({ masquee: 'false', note: 1 }))).toEqual([]);
    expect(notes(await lister({ telephone: telephone.replace('+212', '0') }))).toEqual([
      1, 4, 4, 5,
    ]);
    const { rows } = await pool.query<{ telephone: string }>(
      'SELECT telephone FROM utilisateur WHERE id = $1',
      [client.id],
    );
    expect(notes(await lister({ telephone: rows[0].telephone }))).toEqual([4, 5]);
  });

  it('la moyenne et la répartition ne comptent que les notes visibles', async () => {
    const repartition = { '1': 0, '2': 0, '3': 0, '4': 2, '5': 1 };
    const tout = await resumer();
    expect(tout).toMatchObject({ total: 4, visibles: 3, masquees: 1, repartition });
    expect(tout.moyenne).toBeCloseTo(13 / 3, 5);
    // La note choisie change les compteurs, pas la moyenne.
    const notees5 = await resumer({ note: 5 });
    expect(notees5).toMatchObject({ total: 1, visibles: 1, masquees: 0, repartition });
    expect(notees5.moyenne).toBeCloseTo(13 / 3, 5);
    expect(await resumer({ telephone: '999999999999999' })).toEqual({
      total: 0,
      visibles: 0,
      masquees: 0,
      moyenne: null,
      repartition: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
    });
  });

  it('refuse une note hors de 1 à 5 et un téléphone qui n’est pas un numéro', async () => {
    for (const route of ['/admin/evaluations', '/admin/evaluations/resume']) {
      for (const q of [
        { note: 6 },
        { note: 'x' },
        { telephone: '%' },
        { telephone: "0' OR 1=1" },
      ]) {
        expect((await lire(support, route, q)).status).toBe(400);
      }
    }
  });

  it('annulations répétées : prénom et nom du client, sans CIN', async () => {
    for (let i = 0; i < 2; i++) {
      const id = await course(client, 'ANNULEE');
      await pool.query(
        `INSERT INTO transition_etat (reservation_id, de, vers, acteur)
         VALUES ($1, 'DEMANDEE', 'ACCEPTEE', 'CHAUFFEUR'), ($1, 'ACCEPTEE', 'ANNULEE', 'CLIENT')`,
        [id],
      );
    }
    const r = await lire(support, '/admin/annulations', { jours: 1, min: 2 });
    const c = r.body.find((x: { utilisateurId: string }) => x.utilisateurId === client.id);
    expect(c).toMatchObject({ prenom: 'Salma', nom: 'Bennani', annulations: 2, suspendu: false });
    expect(Object.keys(c)).not.toContain('cin');
  });

  it('droits : refus pour CLIENT, CHAUFFEUR et sans jeton', async () => {
    for (const route of [
      '/admin/evaluations',
      '/admin/evaluations/resume',
      '/admin/annulations?jours=30&min=3',
    ]) {
      expect((await lire(client, route)).status).toBe(403);
      expect((await lire(taxi.chauffeur, route)).status).toBe(403);
      expect((await request(app.getHttpServer()).get(route)).status).toBe(401);
    }
  });
});
