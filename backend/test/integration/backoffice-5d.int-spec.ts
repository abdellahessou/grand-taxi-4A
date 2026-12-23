import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import {
  VERSION_MODELE,
  VERSION_REFERENCE_JOUR,
  VERSION_REFERENCE_TYPE,
} from '../../src/prevision/versions';
import { REDIS } from '../../src/redis/redis.module';
import { Compte, Fixtures, Points, Taxi } from '../support/fixtures';

/*
 * Partie 5D (routes du back-office) contre PostgreSQL et Redis réels : droits ADMIN et SUPPORT,
 * comptes et suspension, signalements (migration 014), évaluations masquées, annulations
 * répétées, paramètres modifiables (liste blanche, bornes, qui et quand) et statistiques
 * (créneaux en heure UTC, décision de 4D).
 */

const LIGNE = 'Agdal → Hay Riad';

let app: INestApplication;
let pool: Pool;
let redis: Redis;
let fx: Fixtures;
let ligneId: string;
let points: Points;
let admin: Compte;
let support: Compte;
let parametresAvant: { cle: string; valeur: string; modifie_le: Date; modifie_par: string }[];

const http = () => request(app.getHttpServer());
const bearer = (c: Compte) => ({ Authorization: `Bearer ${c.jeton}` });

async function telephone(c: Compte): Promise<string> {
  const r = await pool.query<{ telephone: string }>(
    'SELECT telephone FROM utilisateur WHERE id = $1',
    [c.id],
  );
  return r.rows[0].telephone;
}

async function demander(client: Compte, taxi: Taxi) {
  const r = await http().post('/reservations').set(bearer(client)).send({
    serviceId: taxi.serviceId,
    nbPlaces: 1,
    priseEnCharge: points.pec,
    depose: points.depose,
    cleIdempotence: randomUUID(),
  });
  expect(r.status).toBe(201);
  return r.body as { id: string; demandeeLe: string; expireLe: string };
}

const action = (c: Compte, id: string, nom: string) =>
  http().post(`/reservations/${id}/${nom}`).set(bearer(c));

/** Réservation acceptée par le chauffeur (le client peut alors signaler). */
async function acceptee(client: Compte, taxi: Taxi) {
  const r = await demander(client, taxi);
  expect((await action(taxi.chauffeur, r.id, 'accepter')).status).toBe(200);
  return r;
}

/** Course terminée et notée [note] par le client. */
async function noteeA(client: Compte, taxi: Taxi, note: number): Promise<string> {
  const r = await acceptee(client, taxi);
  await pool.query(`UPDATE reservation SET etat = 'TERMINEE', terminee_le = now() WHERE id = $1`, [
    r.id,
  ]);
  await pool.query(
    'UPDATE service_taxi SET places_reservees = places_reservees - 1 WHERE id = $1',
    [taxi.serviceId],
  );
  const e = await http()
    .post(`/reservations/${r.id}/evaluation`)
    .set(bearer(client))
    .send({ note });
  expect(e.status).toBe(201);
  return r.id;
}

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.init();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  redis = app.get<Redis>(REDIS);
  fx = new Fixtures(pool, app.get(JetonsService));
  ligneId = await fx.ligneId(LIGNE);
  points = await fx.points(ligneId);
  admin = await fx.compte('ADMIN');
  support = await fx.compte('SUPPORT');
  parametresAvant = (
    await pool.query(
      `SELECT cle, valeur, modifie_le, modifie_par FROM parametre
        WHERE cle IN ('expiration_demande_s', 'corridor_m', 'attente_absent_s', 'marche_max_m',
                      'deviation_s')`,
    )
  ).rows;
});

afterAll(async () => {
  try {
    for (const p of parametresAvant ?? []) {
      await pool.query(
        'UPDATE parametre SET valeur = $2, modifie_le = $3, modifie_par = $4 WHERE cle = $1',
        [p.cle, p.valeur, p.modifie_le, p.modifie_par],
      );
    }
    if (fx) await fx.nettoyer(redis);
  } finally {
    await app?.close();
    await pool?.end();
  }
});

describe('droits du back-office (HR-9)', () => {
  it('client et chauffeur : 403 partout ; support : 403 sur les routes ADMIN', async () => {
    const [client] = await fx.clients(1);
    for (const route of ['/admin/utilisateurs', '/admin/signalements', '/admin/statistiques']) {
      expect((await http().get(route).set(bearer(client))).status).toBe(403);
    }
    for (const route of ['/admin/parametres', '/admin/statistiques', '/admin/villes']) {
      expect((await http().get(route).set(bearer(support))).status).toBe(403);
    }
    const p = await http()
      .patch('/admin/parametres/corridor_m')
      .set(bearer(support))
      .send({ valeur: 300 });
    expect(p.status).toBe(403);
    for (const route of ['/admin/utilisateurs', '/admin/signalements', '/admin/evaluations']) {
      expect((await http().get(route).set(bearer(support))).status).toBe(200);
      expect((await http().get(route).set(bearer(admin))).status).toBe(200);
    }
  });
});

describe('EF-32 : comptes et suspension', () => {
  it('cherche par une partie du téléphone et filtre par rôle', async () => {
    const [client] = await fx.clients(1);
    const tel = await telephone(client);
    const r = await http()
      .get('/admin/utilisateurs')
      .query({ telephone: tel.slice(-6), role: 'CLIENT' })
      .set(bearer(support));
    expect(r.status).toBe(200);
    expect(r.body).toEqual([
      expect.objectContaining({ id: client.id, telephone: tel, role: 'CLIENT', suspendu: false }),
    ]);
    expect(r.body[0]).not.toHaveProperty('mot_de_passe_hash');
    const mauvais = await http()
      .get('/admin/utilisateurs')
      .query({ telephone: "1' OR '1'='1" })
      .set(bearer(support));
    expect(mauvais.status).toBe(400);
  });

  it('le support suspend un client, jamais un admin (403) ni son propre compte (409)', async () => {
    const [client] = await fx.clients(1);
    const url = (id: string) => `/admin/utilisateurs/${id}/suspension`;
    const ok = await http().patch(url(client.id)).set(bearer(support)).send({ suspendu: true });
    expect(ok.body).toEqual({ id: client.id, suspendu: true });
    const reactive = await http()
      .patch(url(client.id))
      .set(bearer(support))
      .send({ suspendu: false });
    expect(reactive.body.suspendu).toBe(false);
    const surAdmin = await http()
      .patch(url(admin.id))
      .set(bearer(support))
      .send({ suspendu: true });
    expect(surAdmin.status).toBe(403);
    const soiMeme = await http()
      .patch(url(support.id))
      .set(bearer(support))
      .send({ suspendu: true });
    expect(soiMeme.status).toBe(409);
  });
});

describe('EF-31 : signalements (D9 a, migration 014)', () => {
  it('liste, traite avec qui et quand, filtre par statut, rouvre', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const r = await acceptee(client, taxi);
    const s = await http()
      .post(`/reservations/${r.id}/signalement`)
      .set(bearer(client))
      .send({ motif: 'COMPORTEMENT' });
    expect(s.status).toBe(201);
    const id = s.body.id as string;

    const ouverts = await http()
      .get('/admin/signalements')
      .query({ statut: 'OUVERT' })
      .set(bearer(support));
    expect(ouverts.body).toContainEqual(
      expect.objectContaining({
        id,
        motif: 'COMPORTEMENT',
        statut: 'OUVERT',
        reservationId: r.id,
        traitePar: null,
        auteur: expect.objectContaining({ id: client.id }),
        chauffeur: expect.objectContaining({
          id: taxi.chauffeur.id,
          chauffeurId: taxi.chauffeurId,
        }),
      }),
    );

    const t = await http()
      .patch(`/admin/signalements/${id}`)
      .set(bearer(support))
      .send({ statut: 'TRAITE' });
    expect(t.status).toBe(200);
    expect(t.body).toMatchObject({ id, statut: 'TRAITE' });
    const traites = await http()
      .get('/admin/signalements')
      .query({ statut: 'TRAITE' })
      .set(bearer(support));
    const ligne = traites.body.find((x: { id: string }) => x.id === id);
    expect(ligne.traitePar).toBe(await telephone(support));
    expect(ligne.traiteLe).not.toBeNull();

    // L'historique de la course reste lisible par le support (GET /reservations/:id, 4C).
    const h = await http().get(`/reservations/${r.id}`).set(bearer(support));
    expect(h.status).toBe(200);
    expect(h.body.transitions.map((x: { vers: string }) => x.vers)).toEqual([
      'DEMANDEE',
      'ACCEPTEE',
    ]);

    const rouvert = await http()
      .patch(`/admin/signalements/${id}`)
      .set(bearer(support))
      .send({ statut: 'OUVERT' });
    expect(rouvert.body.traiteLe).toBeNull();
    const inconnu = await http()
      .patch(`/admin/signalements/${id}`)
      .set(bearer(support))
      .send({ statut: 'SUPPRIME' });
    expect(inconnu.status).toBe(400);
    const absent = await http()
      .patch(`/admin/signalements/${randomUUID()}`)
      .set(bearer(support))
      .send({ statut: 'CLASSE' });
    expect(absent.status).toBe(404);
  });
});

describe('EF-33 : évaluations masquées', () => {
  it('masquer recalcule la note du chauffeur, réafficher la rétablit', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [a, b] = await fx.clients(2);
    await noteeA(a, taxi, 5);
    const abusive = await noteeA(b, taxi, 1);

    const liste = await http().get('/admin/evaluations').set(bearer(support));
    expect(liste.body).toContainEqual(
      expect.objectContaining({
        reservationId: abusive,
        note: 1,
        masquee: false,
        ligneNom: LIGNE,
        chauffeur: expect.objectContaining({ id: taxi.chauffeurId, noteMoyenne: 3 }),
      }),
    );
    const m = await http()
      .patch(`/admin/evaluations/${abusive}`)
      .set(bearer(support))
      .send({ masquee: true });
    expect(m.body).toEqual({ reservationId: abusive, masquee: true, noteChauffeur: 5 });
    const masquees = await http()
      .get('/admin/evaluations')
      .query({ masquee: 'true' })
      .set(bearer(support));
    expect(masquees.body.map((x: { reservationId: string }) => x.reservationId)).toContain(abusive);
    const r = await http()
      .patch(`/admin/evaluations/${abusive}`)
      .set(bearer(support))
      .send({ masquee: false });
    expect(r.body.noteChauffeur).toBe(3);
    const absente = await http()
      .patch(`/admin/evaluations/${randomUUID()}`)
      .set(bearer(support))
      .send({ masquee: true });
    expect(absente.status).toBe(404);
  });
});

describe('EF-34 : annulations répétées après acceptation (D10 a)', () => {
  it('compte seulement les annulations du client après ACCEPTEE, au seuil demandé', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    for (let i = 0; i < 3; i++) {
      const r = await acceptee(client, taxi);
      expect((await action(client, r.id, 'annuler')).status).toBe(200);
    }
    // Une annulation avant acceptation ne compte pas.
    const avant = await demander(client, taxi);
    expect((await action(client, avant.id, 'annuler')).status).toBe(200);

    const trois = await http().get('/admin/annulations').set(bearer(support));
    expect(trois.body).toContainEqual(
      expect.objectContaining({ utilisateurId: client.id, annulations: 3, suspendu: false }),
    );
    const quatre = await http().get('/admin/annulations').query({ min: 4 }).set(bearer(support));
    expect(quatre.body.map((x: { utilisateurId: string }) => x.utilisateurId)).not.toContain(
      client.id,
    );
    const invalide = await http()
      .get('/admin/annulations')
      .query({ jours: 0 })
      .set(bearer(support));
    expect(invalide.status).toBe(400);
  });
});

describe('EF-29 : paramètres modifiables (D8 a)', () => {
  it('liste blanche de 5 clés (dont marche_max_m et deviation_s, 6-C), sans detour_max_s', async () => {
    const r = await http().get('/admin/parametres').set(bearer(admin));
    expect(r.body.map((p: { cle: string }) => p.cle).sort()).toEqual([
      'attente_absent_s',
      'corridor_m',
      'deviation_s',
      'expiration_demande_s',
      'marche_max_m',
    ]);
    expect(r.body).toContainEqual(
      expect.objectContaining({ cle: 'marche_max_m', valeur: 500, min: 100, max: 1000 }),
    );
    expect(r.body).toContainEqual(
      expect.objectContaining({ cle: 'deviation_s', valeur: 30, min: 15, max: 120 }),
    );
    expect(r.body).toContainEqual(
      expect.objectContaining({ cle: 'expiration_demande_s', min: 15, max: 120, unite: 's' }),
    );
  });

  it('garde qui et quand, et la demande suivante expire au nouveau délai', async () => {
    const m = await http()
      .patch('/admin/parametres/expiration_demande_s')
      .set(bearer(admin))
      .send({ valeur: 45 });
    expect(m.status).toBe(200);
    expect(m.body).toMatchObject({
      cle: 'expiration_demande_s',
      valeur: 45,
      modifiePar: await telephone(admin),
    });
    expect(Date.now() - Date.parse(m.body.modifieLe)).toBeLessThan(10_000);

    const taxi = await fx.taxi(LIGNE);
    const [client] = await fx.clients(1);
    const r = await demander(client, taxi);
    expect(Date.parse(r.expireLe) - Date.parse(r.demandeeLe)).toBe(45_000);
  });

  it("migration 015 : detour_max_s n'existe plus dans la table parametre (RM-09)", async () => {
    const r = await pool.query("SELECT 1 FROM parametre WHERE cle = 'detour_max_s'");
    expect(r.rowCount).toBe(0);
  });

  it('refuse une valeur hors bornes (400) et une clé hors liste (404)', async () => {
    const trop = await http()
      .patch('/admin/parametres/corridor_m')
      .set(bearer(admin))
      .send({ valeur: 900 });
    expect(trop.status).toBe(400);
    expect(trop.body.message).toBe('corridor_m : entre 100 et 800 m');
    const peu = await http()
      .patch('/admin/parametres/attente_absent_s')
      .set(bearer(admin))
      .send({ valeur: 59 });
    expect(peu.status).toBe(400);
    const detour = await http()
      .patch('/admin/parametres/detour_max_s')
      .set(bearer(admin))
      .send({ valeur: 60 });
    expect(detour.status).toBe(404);
    const texte = await http()
      .patch('/admin/parametres/corridor_m')
      .set(bearer(admin))
      .send({ valeur: '300' });
    expect(texte.status).toBe(400);
  });

  it('6-C : la marche maximale ne descend jamais sous le corridor', async () => {
    const marche = await http()
      .patch('/admin/parametres/marche_max_m')
      .set(bearer(admin))
      .send({ valeur: 250 });
    expect(marche.status).toBe(400);
    expect(marche.body.message).toBe(
      'marche_max_m (250 m) ne peut pas être inférieur à corridor_m (300 m)',
    );
    const corridor = await http()
      .patch('/admin/parametres/corridor_m')
      .set(bearer(admin))
      .send({ valeur: 600 });
    expect(corridor.status).toBe(400);
    const ok = await http()
      .patch('/admin/parametres/marche_max_m')
      .set(bearer(admin))
      .send({ valeur: 300 });
    expect(ok.status).toBe(200);
  });
});

describe('EF-30 : statistiques (D7 a, heure UTC)', () => {
  it('une réservation à 08:30 UTC tombe dans le créneau 08h, une à 09:00 dans le 09h', async () => {
    const taxi = await fx.taxi(LIGNE);
    const [a, b] = await fx.clients(2);
    const r1 = await demander(a, taxi);
    const r2 = await demander(b, taxi);
    expect((await action(taxi.chauffeur, r2.id, 'refuser')).status).toBe(200);
    // Jour isolé du reste des données ; Rabat = UTC depuis le 20/09/2026 (décision de 4D).
    await pool.query(
      `UPDATE reservation SET demandee_le = $2, expire_le = $2::timestamptz + interval '30 s'
        WHERE id = $1`,
      [r1.id, '2026-10-05T08:30:00Z'],
    );
    await pool.query(
      `UPDATE reservation SET demandee_le = $2, expire_le = $2::timestamptz + interval '30 s'
        WHERE id = $1`,
      [r2.id, '2026-10-05T09:00:00Z'],
    );

    const s = await http()
      .get('/admin/statistiques')
      .query({ du: '2026-10-05', au: '2026-10-05', ligneId })
      .set(bearer(admin));
    expect(s.status).toBe(200);
    expect(s.body).toMatchObject({ du: '2026-10-05', au: '2026-10-05', total: 2, tauxRefus: 50 });
    expect(s.body.parCreneau).toEqual([
      { ligneId, heure: 8, total: 1 },
      { ligneId, heure: 9, total: 1 },
    ]);
    expect(s.body.parLigne).toEqual([
      expect.objectContaining({ ligneId, nom: LIGNE, total: 2, refusees: 1, tauxRefus: 50 }),
    ]);
    expect(s.body.prevision).toEqual([]);

    const veille = await http()
      .get('/admin/statistiques')
      .query({ du: '2026-10-04', au: '2026-10-04', ligneId })
      .set(bearer(admin));
    expect(veille.body.total).toBe(0);
    const inverse = await http()
      .get('/admin/statistiques')
      .query({ du: '2026-10-06', au: '2026-10-05' })
      .set(bearer(admin));
    expect(inverse.status).toBe(400);
  });

  it('EF-45 : prévision du modèle seulement, sans additionner les références', async () => {
    // Jour isolé, loin des autres données ; les lignes ajoutées sont retirées à la fin.
    const ajouter = (heure: string, demandes: number, version: string) =>
      pool.query(
        `INSERT INTO prevision_demande (ligne_id, creneau_debut, demandes_prevues, version_modele)
         VALUES ($1, $2, $3, $4)`,
        [ligneId, `2031-03-03T${heure}:00:00Z`, demandes, version],
      );
    try {
      await ajouter('08', 4.5, VERSION_MODELE);
      await ajouter('08', 9, VERSION_REFERENCE_JOUR);
      await ajouter('08', 7, VERSION_REFERENCE_TYPE);
      const s = await http()
        .get('/admin/statistiques')
        .query({ du: '2031-03-03', au: '2031-03-03', ligneId })
        .set(bearer(admin));
      expect(s.status).toBe(200);
      expect(s.body.prevision).toEqual([{ ligneId, heure: 8, passagers: 4.5 }]);
    } finally {
      await pool.query(`DELETE FROM prevision_demande WHERE creneau_debut::date = '2031-03-03'`);
    }
  });
});

describe('EF-28 : villes', () => {
  it('liste les villes avec le nombre de lignes', async () => {
    const r = await http().get('/admin/villes').set(bearer(admin));
    expect(r.body).toContainEqual(
      expect.objectContaining({ nom: 'Rabat', lignes: expect.any(Number) }),
    );
    expect(r.body.find((v: { nom: string }) => v.nom === 'Rabat').lignes).toBeGreaterThanOrEqual(4);
  });
});
