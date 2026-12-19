import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { VERSION_CONFIDENTIALITE } from '../../src/comptes/confidentialite';
import { SmsJournal } from '../../src/sms/sms';
import { importerDossier, lireBbox } from '../../scripts/importer-geojson';

/*
 * Partie 6-A : comptes et profils, contre PostGIS et Redis réels. Création des comptes
 * chauffeurs par l'ADMIN (RM-19), mot de passe temporaire (RM-20, D4 a, D5 a, D6 a), CIN
 * (RM-21), échéances (RM-22), profil, suppression du compte client (D7 a), historique du
 * chauffeur (EF-57, EF-58) et prénom du client (option B).
 */

const RACINE = path.join(__dirname, '..', '..');
const TSX = path.join(RACINE, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const MDP = 'motdepasse-test-6a';
const AUTRE_MDP = 'nouveau-mdp-test-6a';

let pool: Pool;
let app: INestApplication;
let sms: SmsJournal;
let admin: string;
let support: string;
// Les ids plutôt que les téléphones : un compte supprimé n'a plus de téléphone (D7 a).
const utilisateursCrees: string[] = [];

const http = () => request(app.getHttpServer());
const bearer = (jeton: string) => ({ Authorization: `Bearer ${jeton}` });
const suffixe = () => String(randomInt(0, 1e6)).padStart(6, '0');
const nouveauTelephone = () => `06${String(randomInt(0, 1e8)).padStart(8, '0')}`;
const international = (t: string) => `+212${t.slice(1)}`;
const dans = (jours: number) =>
  new Date(Date.now() + jours * 86_400_000).toISOString().slice(0, 10);

async function compteBackoffice(role: 'ADMIN' | 'SUPPORT'): Promise<string> {
  const tel = nouveauTelephone();
  execFileSync(process.execPath, [TSX, 'scripts/creer-admin.ts', role, tel, MDP], {
    cwd: RACINE,
    env: process.env,
    stdio: 'pipe',
  });
  const r = await http().post('/auth/connexion').send({ telephone: tel, motDePasse: MDP });
  expect(r.status).toBe(200);
  utilisateursCrees.push(r.body.utilisateur.id);
  return r.body.jetons.acces as string;
}

async function inscrireClient() {
  const telephone = nouveauTelephone();
  const r = await http()
    .post('/auth/inscription')
    .send({ telephone, motDePasse: MDP, prenom: 'Salma', consentement: true });
  expect(r.status).toBe(201);
  utilisateursCrees.push(r.body.utilisateur.id);
  return { telephone, id: r.body.utilisateur.id as string, jetons: r.body.jetons };
}

function dossier(o: { permisFin?: string; agrementFin?: string; cin?: string } = {}) {
  return {
    prenom: 'Hassan',
    nom: 'Test',
    cin: o.cin ?? `AB${suffixe()}`,
    telephone: nouveauTelephone(),
    permisConfiance: { numero: `PC-${suffixe()}`, dateFin: o.permisFin ?? '2030-12-31' },
    vehicule: { immatriculation: `T6A-${suffixe()}`, numeroTaxi: String(randomInt(1, 999)) },
    agrement: {
      numero: `AG6A-${suffixe()}`,
      dateFin: o.agrementFin ?? '2030-12-31',
      titulaireNom: 'Titulaire 6A',
    },
  };
}

async function creerChauffeur(d = dossier()) {
  const r = await http().post('/admin/chauffeurs').set(bearer(admin)).send(d);
  expect(r.status).toBe(201);
  utilisateursCrees.push(r.body.chauffeur.utilisateurId);
  return { dossier: d, ...r.body };
}

/** Chauffeur prêt à rouler : mot de passe temporaire déjà remplacé par MDP. */
async function chauffeurActif() {
  const c = await creerChauffeur();
  const cx = await http()
    .post('/auth/connexion')
    .send({ telephone: c.dossier.telephone, motDePasse: c.motDePasseTemporaire });
  const m = await http()
    .patch('/moi/mot-de-passe')
    .set(bearer(cx.body.jetons.acces))
    .send({ ancien: c.motDePasseTemporaire, nouveau: MDP });
  expect(m.status).toBe(200);
  return { ...c, jetons: m.body.jetons as { acces: string; refresh: string } };
}

async function idLigne(nom: string): Promise<string> {
  const r = await pool.query<{ id: string }>('SELECT id FROM ligne WHERE nom = $1', [nom]);
  return r.rows[0].id;
}

/** Réservation posée en SQL dans l'état voulu : le cycle complet est testé en 4C et 5C. */
async function reservation(clientId: string, serviceId: string, etat: string): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO reservation (client_id, service_id, nb_places, point_prise_en_charge, point_depose,
                              abscisse_pec_m, abscisse_depose_m, cle_idempotence, expire_le, etat,
                              terminee_le)
     VALUES ($1, $2, 1, ST_SetSRID(ST_MakePoint(-6.856, 33.9925), 4326),
             ST_SetSRID(ST_MakePoint(-6.872, 33.959), 4326), 900, 6000, gen_random_uuid(),
             now() + interval '30 seconds', $3::etat_reservation,
             CASE WHEN $3::etat_reservation = 'TERMINEE' THEN now() END)
     RETURNING id`,
    [clientId, serviceId, etat],
  );
  return r.rows[0].id;
}

beforeAll(async () => {
  execFileSync(process.execPath, [TSX, 'scripts/migrer.ts'], {
    cwd: RACINE,
    env: process.env,
    stdio: 'inherit',
  });
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await importerDossier(
    pool,
    path.join(RACINE, 'data', 'geojson'),
    lireBbox(process.env.RABAT_BBOX),
  );
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideGuard(ThrottlerGuard)
    .useValue({ canActivate: () => true })
    .compile();
  app = module.createNestApplication();
  configurerApp(app);
  await app.init();
  sms = app.get(SmsJournal);
  admin = await compteBackoffice('ADMIN');
  support = await compteBackoffice('SUPPORT');
});

afterAll(async () => {
  if (!pool) return;
  const ids = utilisateursCrees;
  const jetons = app.get(JetonsService);
  for (const id of ids) await jetons.revoquerTout(id);
  await app.close();
  const ch = await pool.query<{ id: string }>(
    'SELECT id FROM chauffeur WHERE utilisateur_id = ANY($1)',
    [ids],
  );
  const chIds = ch.rows.map((r) => r.id);
  const v = await pool.query<{ id: string; agrement_id: string }>(
    `SELECT DISTINCT v.id, v.agrement_id FROM vehicule v
       JOIN chauffeur_vehicule cv ON cv.vehicule_id = v.id WHERE cv.chauffeur_id = ANY($1)`,
    [chIds],
  );
  await pool.query(
    `DELETE FROM transition_etat WHERE reservation_id IN (
       SELECT id FROM reservation WHERE client_id = ANY($1)
          OR service_id IN (SELECT id FROM service_taxi WHERE chauffeur_id = ANY($2)))`,
    [ids, chIds],
  );
  await pool.query(
    `DELETE FROM reservation WHERE client_id = ANY($1)
        OR service_id IN (SELECT id FROM service_taxi WHERE chauffeur_id = ANY($2))`,
    [ids, chIds],
  );
  await pool.query('DELETE FROM service_taxi WHERE chauffeur_id = ANY($1)', [chIds]);
  await pool.query('DELETE FROM chauffeur_vehicule WHERE chauffeur_id = ANY($1)', [chIds]);
  await pool.query('DELETE FROM chauffeur WHERE id = ANY($1)', [chIds]);
  await pool.query('DELETE FROM vehicule WHERE id = ANY($1)', [v.rows.map((r) => r.id)]);
  const ag = await pool.query<{ titulaire_id: string }>(
    'DELETE FROM agrement WHERE id = ANY($1) RETURNING titulaire_id',
    [v.rows.map((r) => r.agrement_id)],
  );
  await pool.query('DELETE FROM titulaire_agrement WHERE id = ANY($1)', [
    ag.rows.map((r) => r.titulaire_id),
  ]);
  await pool.query('DELETE FROM appareil_notification WHERE utilisateur_id = ANY($1)', [ids]);
  await pool.query('DELETE FROM utilisateur WHERE id = ANY($1)', [ids]);
  await pool.end();
});

describe('inscription du client (EF-49, EF-60, option B, D9 a)', () => {
  it('enregistre le prénom et le consentement avec sa version', async () => {
    const c = await inscrireClient();
    const r = await pool.query(
      'SELECT prenom, nom, consentement_le, consentement_version FROM utilisateur WHERE id = $1',
      [c.id],
    );
    expect(r.rows[0]).toMatchObject({
      prenom: 'Salma',
      nom: null,
      consentement_version: VERSION_CONFIDENTIALITE,
    });
    expect(r.rows[0].consentement_le).toBeInstanceOf(Date);
  });

  it.each([
    ['sans prénom', { prenom: undefined }],
    ['avec un prénom vide', { prenom: '   ' }],
    ['sans consentement', { consentement: undefined }],
    ['avec le consentement refusé', { consentement: false }],
    ['avec un mot de passe de 7 caractères', { motDePasse: 'abcdefg' }],
    ['avec un nom de famille (option B)', { nom: 'Alaoui' }],
  ])('refuse une inscription %s (400)', async (_cas, modif) => {
    const r = await http()
      .post('/auth/inscription')
      .send({
        telephone: nouveauTelephone(),
        motDePasse: MDP,
        prenom: 'Salma',
        consentement: true,
        ...modif,
      });
    expect(r.status).toBe(400);
  });

  it('refuse un mot de passe égal au numéro de téléphone (400)', async () => {
    const tel = nouveauTelephone();
    const r = await http()
      .post('/auth/inscription')
      .send({ telephone: tel, motDePasse: tel, prenom: 'Salma', consentement: true });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body.message)).toMatch(/téléphone/);
  });

  it("n'a plus de route publique d'inscription chauffeur (404)", async () => {
    const r = await http().post('/auth/inscription/chauffeur').send({});
    expect(r.status).toBe(404);
  });
});

describe('création du compte chauffeur par l’ADMIN (EF-50, RM-19, D1 a, D2 a, D5 a)', () => {
  it('crée un compte validé, renvoie le mot de passe temporaire une fois et l’envoie par SMS', async () => {
    const avant = Date.now();
    const c = await creerChauffeur();
    expect(c.chauffeur.statut).toBe('VALIDE');
    expect(c.vehicule).toMatchObject({ statut: 'VALIDE', existant: false });
    expect(c.agrement).toMatchObject({ statut: 'VALIDE', existant: false });
    expect(c.motDePasseTemporaire).toMatch(/^[A-HJ-NP-Za-km-z2-9]{10}$/);
    // D6 a : 72 heures (paramètre mdp_temporaire_duree_h).
    const duree = new Date(c.expireLe).getTime() - avant;
    expect(duree).toBeGreaterThan(71.9 * 3_600_000);
    expect(duree).toBeLessThan(72.1 * 3_600_000);

    const envoye = sms.historique.filter((m) => m.telephone === international(c.dossier.telephone));
    expect(envoye).toHaveLength(1);
    expect(envoye[0]).toMatchObject({ type: 'MOT_DE_PASSE_TEMPORAIRE' });
    expect(envoye[0].texte).toContain(c.motDePasseTemporaire);

    const u = await pool.query(
      `SELECT u.prenom, u.nom, u.mot_de_passe_temporaire, ch.cin, ch.numero_permis,
              to_char(ch.permis_fin, 'YYYY-MM-DD') AS permis_fin, t.nom AS titulaire
         FROM utilisateur u JOIN chauffeur ch ON ch.utilisateur_id = u.id
         JOIN agrement a ON a.id = $2 JOIN titulaire_agrement t ON t.id = a.titulaire_id
        WHERE u.id = $1`,
      [c.chauffeur.utilisateurId, c.agrement.id],
    );
    expect(u.rows[0]).toEqual({
      prenom: 'Hassan',
      nom: 'Test',
      mot_de_passe_temporaire: true,
      cin: c.dossier.cin,
      numero_permis: c.dossier.permisConfiance.numero,
      permis_fin: '2030-12-31',
      titulaire: 'Titulaire 6A',
    });
  });

  it('normalise le CIN saisi avec espaces et minuscules', async () => {
    const cin = `ab ${suffixe()}`;
    const c = await creerChauffeur(dossier({ cin }));
    const r = await pool.query('SELECT cin FROM chauffeur WHERE id = $1', [c.chauffeur.id]);
    expect(r.rows[0].cin).toBe(cin.replace(' ', '').toUpperCase());
  });

  it('refuse un CIN, un téléphone ou un permis invalides (400), sans rien créer', async () => {
    const cas = [
      dossier({ cin: '123456' }),
      dossier({ permisFin: '2020-01-01' }),
      dossier({ agrementFin: '2020-01-01' }),
      { ...dossier(), telephone: '+33612345678' },
    ];
    for (const d of cas) {
      const r = await http().post('/admin/chauffeurs').set(bearer(admin)).send(d);
      expect(r.status).toBe(400);
      const n = await pool.query('SELECT 1 FROM vehicule WHERE immatriculation = $1', [
        d.vehicule.immatriculation,
      ]);
      expect(n.rows).toHaveLength(0);
    }
  });

  it('refuse un téléphone ou un CIN déjà utilisés (409), sans créer de véhicule', async () => {
    const c = await creerChauffeur();
    const memeTel = { ...dossier(), telephone: c.dossier.telephone };
    const r1 = await http().post('/admin/chauffeurs').set(bearer(admin)).send(memeTel);
    expect(r1.status).toBe(409);
    expect(r1.body.message).toMatch(/téléphone/);
    const memeCin = dossier({ cin: c.dossier.cin });
    const r2 = await http().post('/admin/chauffeurs').set(bearer(admin)).send(memeCin);
    expect(r2.status).toBe(409);
    expect(r2.body.message).toMatch(/CIN/);
    const n = await pool.query('SELECT 1 FROM vehicule WHERE immatriculation = ANY($1)', [
      [memeTel.vehicule.immatriculation, memeCin.vehicule.immatriculation],
    ]);
    expect(n.rows).toHaveLength(0);
  });

  it('est réservée à l’ADMIN : le support et un client reçoivent 403', async () => {
    const client = await inscrireClient();
    for (const jeton of [support, client.jetons.acces]) {
      const r = await http().post('/admin/chauffeurs').set(bearer(jeton)).send(dossier());
      expect(r.status).toBe(403);
    }
  });
});

describe('mot de passe temporaire (RM-20, D4 a, D6 a)', () => {
  it('oblige à le changer : seules GET /moi et PATCH /moi/mot-de-passe répondent', async () => {
    const c = await creerChauffeur();
    const cx = await http()
      .post('/auth/connexion')
      .send({ telephone: c.dossier.telephone, motDePasse: c.motDePasseTemporaire });
    expect(cx.status).toBe(200);
    expect(cx.body.doitChangerMotDePasse).toBe(true);
    const acces = cx.body.jetons.acces as string;

    const bloque = await http().get('/services/courant').set(bearer(acces));
    expect(bloque.status).toBe(403);
    expect(bloque.body.code).toBe('MOT_DE_PASSE_A_CHANGER');
    expect((await http().get('/lignes').set(bearer(acces))).status).toBe(403);
    expect((await http().get('/moi').set(bearer(acces))).status).toBe(200);

    // Le rafraîchissement relit le drapeau en base : il ne débloque rien.
    const rf = await http().post('/auth/rafraichir').send({ refreshToken: cx.body.jetons.refresh });
    expect(rf.status).toBe(200);
    expect((await http().get('/lignes').set(bearer(rf.body.acces))).status).toBe(403);

    const meme = await http()
      .patch('/moi/mot-de-passe')
      .set(bearer(rf.body.acces))
      .send({ ancien: c.motDePasseTemporaire, nouveau: c.motDePasseTemporaire });
    expect(meme.status).toBe(400);

    const ok = await http()
      .patch('/moi/mot-de-passe')
      .set(bearer(rf.body.acces))
      .send({ ancien: c.motDePasseTemporaire, nouveau: MDP });
    expect(ok.status).toBe(200);
    expect((await http().get('/lignes').set(bearer(ok.body.jetons.acces))).status).toBe(200);
    // Les anciens refresh tokens sont révoqués ; le mot de passe temporaire ne vaut plus rien.
    const ancien = await http().post('/auth/rafraichir').send({ refreshToken: rf.body.refresh });
    expect(ancien.status).toBe(401);
    const temp = await http()
      .post('/auth/connexion')
      .send({ telephone: c.dossier.telephone, motDePasse: c.motDePasseTemporaire });
    expect(temp.status).toBe(401);
    const nouveau = await http()
      .post('/auth/connexion')
      .send({ telephone: c.dossier.telephone, motDePasse: MDP });
    expect(nouveau.body.doitChangerMotDePasse).toBe(false);
  });

  it('expire après 72 h : connexion refusée avec MOT_DE_PASSE_TEMPORAIRE_EXPIRE (401)', async () => {
    const c = await creerChauffeur();
    await pool.query(
      "UPDATE utilisateur SET mdp_temporaire_expire_le = now() - interval '1 minute' WHERE id = $1",
      [c.chauffeur.utilisateurId],
    );
    const r = await http()
      .post('/auth/connexion')
      .send({ telephone: c.dossier.telephone, motDePasse: c.motDePasseTemporaire });
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('MOT_DE_PASSE_TEMPORAIRE_EXPIRE');
  });

  it('expire aussi pour une session ouverte avant l’échéance : changement refusé (401)', async () => {
    const c = await creerChauffeur();
    const cx = await http()
      .post('/auth/connexion')
      .send({ telephone: c.dossier.telephone, motDePasse: c.motDePasseTemporaire });
    await pool.query(
      "UPDATE utilisateur SET mdp_temporaire_expire_le = now() - interval '1 minute' WHERE id = $1",
      [c.chauffeur.utilisateurId],
    );
    const r = await http()
      .patch('/moi/mot-de-passe')
      .set(bearer(cx.body.jetons.acces))
      .send({ ancien: c.motDePasseTemporaire, nouveau: MDP });
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('MOT_DE_PASSE_TEMPORAIRE_EXPIRE');
  });

  it('le support le régénère pour un chauffeur : ancien mot de passe et sessions révoqués (EF-59)', async () => {
    const c = await chauffeurActif();
    const r = await http()
      .post(`/admin/utilisateurs/${c.chauffeur.utilisateurId}/mot-de-passe-temporaire`)
      .set(bearer(support));
    expect(r.status).toBe(200);
    expect(r.body.motDePasseTemporaire).toMatch(/^[A-HJ-NP-Za-km-z2-9]{10}$/);
    expect(sms.historique.at(-1)?.texte).toContain(r.body.motDePasseTemporaire);

    const refresh = await http().post('/auth/rafraichir').send({ refreshToken: c.jetons.refresh });
    expect(refresh.status).toBe(401);
    const ancien = await http()
      .post('/auth/connexion')
      .send({ telephone: c.dossier.telephone, motDePasse: MDP });
    expect(ancien.status).toBe(401);
    const temp = await http()
      .post('/auth/connexion')
      .send({ telephone: c.dossier.telephone, motDePasse: r.body.motDePasseTemporaire });
    expect(temp.body.doitChangerMotDePasse).toBe(true);
  });

  it('refuse un compte du back-office (403), un compte inconnu (404) et son propre compte (409)', async () => {
    const autreAdmin = await pool.query<{ id: string }>(
      "SELECT id FROM utilisateur WHERE role = 'ADMIN' AND id = ANY($1) LIMIT 1",
      [utilisateursCrees],
    );
    const r1 = await http()
      .post(`/admin/utilisateurs/${autreAdmin.rows[0].id}/mot-de-passe-temporaire`)
      .set(bearer(support));
    expect(r1.status).toBe(403);
    const r2 = await http()
      .post(`/admin/utilisateurs/${crypto.randomUUID()}/mot-de-passe-temporaire`)
      .set(bearer(support));
    expect(r2.status).toBe(404);
    const moi = await http().get('/moi').set(bearer(support));
    const r3 = await http()
      .post(`/admin/utilisateurs/${moi.body.id}/mot-de-passe-temporaire`)
      .set(bearer(support));
    expect(r3.status).toBe(409);
    const client = await inscrireClient();
    const r4 = await http()
      .post(`/admin/utilisateurs/${client.id}/mot-de-passe-temporaire`)
      .set(bearer(client.jetons.acces));
    expect(r4.status).toBe(403);
  });
});

describe('CIN (RM-21, EF-53)', () => {
  it('en entier pour l’ADMIN, masqué pour le SUPPORT, absent des apps', async () => {
    const c = await chauffeurActif();
    const cin = c.dossier.cin;
    const filtre = `/admin/utilisateurs?telephone=${c.dossier.telephone.slice(1)}`;

    const a = await http().get(filtre).set(bearer(admin));
    expect(a.body[0]).toMatchObject({ cin, prenom: 'Hassan', nom: 'Test' });
    const s = await http().get(filtre).set(bearer(support));
    expect(s.body[0].cin).toBe(`${cin.slice(0, 4)}****`);
    expect(JSON.stringify(s.body)).not.toContain(cin);

    const ch = await http().get('/admin/chauffeurs').set(bearer(admin));
    expect(
      (ch.body as { id: string; cin: string }[]).find((x) => x.id === c.chauffeur.id)?.cin,
    ).toBe(cin);
    expect((await http().get('/admin/chauffeurs').set(bearer(support))).status).toBe(403);

    const moi = await http().get('/moi').set(bearer(c.jetons.acces));
    expect(moi.status).toBe(200);
    expect(JSON.stringify(moi.body)).not.toContain(cin);
  });
});

describe('profil (EF-55, EF-56)', () => {
  it('donne au chauffeur sa note, son véhicule et ses échéances, sans le modifier', async () => {
    const c = await chauffeurActif();
    const r = await http().get('/moi').set(bearer(c.jetons.acces));
    expect(r.body).toMatchObject({
      role: 'CHAUFFEUR',
      prenom: 'Hassan',
      nom: 'Test',
      nombreCourses: 0,
      chauffeur: {
        noteMoyenne: null,
        permisFin: '2030-12-31',
        vehicule: {
          numeroTaxi: c.dossier.vehicule.numeroTaxi,
          immatriculation: c.dossier.vehicule.immatriculation,
          agrementFin: '2030-12-31',
        },
      },
    });
    // Profil en lecture seule : aucune route de modification (corrections par le support).
    expect((await http().patch('/moi').set(bearer(c.jetons.acces)).send({ nom: 'X' })).status).toBe(
      404,
    );
  });

  it('refuse le changement avec un mauvais ancien mot de passe (401)', async () => {
    const client = await inscrireClient();
    const r = await http()
      .patch('/moi/mot-de-passe')
      .set(bearer(client.jetons.acces))
      .send({ ancien: 'pas-le-bon-mdp', nouveau: AUTRE_MDP });
    expect(r.status).toBe(401);
  });
});

describe('échéances (EF-54, RM-22)', () => {
  it('liste les permis et agréments à moins de 30 jours ou expirés, pour l’ADMIN seul', async () => {
    const c = await creerChauffeur(dossier({ permisFin: dans(10), agrementFin: dans(45) }));
    const autre = await creerChauffeur();
    await pool.query('UPDATE agrement SET date_fin = current_date - 3 WHERE id = $1', [
      autre.agrement.id,
    ]);

    const r = await http().get('/admin/echeances').set(bearer(admin));
    expect(r.status).toBe(200);
    const e = r.body as {
      type: string;
      joursRestants: number;
      chauffeur: { id: string } | null;
      agrement: { id: string } | null;
    }[];
    expect(e.find((x) => x.chauffeur?.id === c.chauffeur.id)).toMatchObject({
      type: 'PERMIS',
      joursRestants: 10,
    });
    expect(e.find((x) => x.agrement?.id === c.agrement.id)).toBeUndefined();
    expect(e.find((x) => x.agrement?.id === autre.agrement.id)).toMatchObject({
      type: 'AGREMENT',
      joursRestants: -3,
    });
    // Du plus urgent au moins urgent.
    const dates = e.map((x) => x.joursRestants);
    expect(dates).toEqual([...dates].sort((a, b) => a - b));
    expect((await http().get('/admin/echeances').set(bearer(support))).status).toBe(403);
  });
});

describe('historique du chauffeur et prénom du client (EF-57, EF-58, option B)', () => {
  it('liste les services terminés, page par page, et cache ceux des autres chauffeurs', async () => {
    const c = await chauffeurActif();
    const autre = await chauffeurActif();
    const client = await inscrireClient();
    const ligne = await idLigne('Agdal → Hay Riad');

    const s = await http()
      .post('/services')
      .set(bearer(c.jetons.acces))
      .send({ vehiculeId: c.vehicule.id, ligneId: ligne, placesLibres: 3 });
    expect(s.status).toBe(201);

    // Option B : prénom visible du chauffeur de l'acceptation à la dépose seulement.
    const resa = await reservation(client.id, s.body.id, 'ACCEPTEE');
    const vue = await http().get(`/reservations/${resa}`).set(bearer(c.jetons.acces));
    expect(vue.body.prenomClient).toBe('Salma');
    await pool.query(
      "UPDATE reservation SET etat = 'TERMINEE', terminee_le = now() WHERE id = $1",
      [resa],
    );
    const apres = await http().get(`/reservations/${resa}`).set(bearer(c.jetons.acces));
    expect(apres.body.prenomClient).toBeNull();

    expect((await http().post('/services/courant/fin').set(bearer(c.jetons.acces))).status).toBe(
      200,
    );
    // Second service, plus récent, sans course.
    const s2 = await http()
      .post('/services')
      .set(bearer(c.jetons.acces))
      .send({ vehiculeId: c.vehicule.id, ligneId: ligne, placesLibres: 3 });
    // Le service en cours n'apparaît pas dans l'historique.
    const h0 = await http().get('/services').set(bearer(c.jetons.acces));
    expect(h0.body.total).toBe(1);
    await http().post('/services/courant/fin').set(bearer(c.jetons.acces));

    const h = await http().get('/services?page=1&taille=1').set(bearer(c.jetons.acces));
    expect(h.status).toBe(200);
    expect(h.body).toMatchObject({ page: 1, taille: 1, total: 2 });
    expect(h.body.elements[0].id).toBe(s2.body.id);
    const p2 = await http().get('/services?page=2&taille=1').set(bearer(c.jetons.acces));
    expect(p2.body.elements[0]).toMatchObject({
      id: s.body.id,
      courses: 1,
      places: 1,
      numeroTaxi: c.dossier.vehicule.numeroTaxi,
      ligne: { id: ligne, nom: 'Agdal → Hay Riad' },
    });

    const d = await http().get(`/services/${s.body.id}`).set(bearer(c.jetons.acces));
    expect(d.status).toBe(200);
    expect(d.body.reservations).toEqual([
      expect.objectContaining({ id: resa, etat: 'TERMINEE', nbPlaces: 1 }),
    ]);
    // Aucune donnée du client dans l'historique.
    expect(JSON.stringify(d.body)).not.toMatch(/Salma|client|telephone/i);

    expect(
      (await http().get(`/services/${s.body.id}`).set(bearer(autre.jetons.acces))).status,
    ).toBe(404);
    expect((await http().get('/services/pas-un-uuid').set(bearer(c.jetons.acces))).status).toBe(
      400,
    );
    expect((await http().get('/services?taille=51').set(bearer(c.jetons.acces))).status).toBe(400);
    expect((await http().get('/services').set(bearer(client.jetons.acces))).status).toBe(403);
  });
});

describe('suppression du compte client (EF-55, D7 a)', () => {
  it('anonymise le compte, garde les réservations et libère le numéro', async () => {
    const client = await inscrireClient();
    const c = await chauffeurActif();
    const ligne = await idLigne('Agdal → Hay Riad');
    const s = await http()
      .post('/services')
      .set(bearer(c.jetons.acces))
      .send({ vehiculeId: c.vehicule.id, ligneId: ligne, placesLibres: 3 });
    const active = await reservation(client.id, s.body.id, 'DEMANDEE');
    await pool.query(
      `INSERT INTO appareil_notification (utilisateur_id, jeton_fcm, plateforme)
       VALUES ($1, 'jeton-test-6a-' || $2, 'android')`,
      [client.id, suffixe()],
    );

    const mauvais = await http()
      .delete('/moi')
      .set(bearer(client.jetons.acces))
      .send({ motDePasse: 'pas-le-bon-mdp' });
    expect(mauvais.status).toBe(401);
    const enCours = await http()
      .delete('/moi')
      .set(bearer(client.jetons.acces))
      .send({ motDePasse: MDP });
    expect(enCours.status).toBe(409);

    await pool.query(
      "UPDATE reservation SET etat = 'ANNULEE', motif_annulation = 'CLIENT' WHERE id = $1",
      [active],
    );
    const ok = await http()
      .delete('/moi')
      .set(bearer(client.jetons.acces))
      .send({ motDePasse: MDP });
    expect(ok.status).toBe(204);

    const u = await pool.query(
      `SELECT telephone, prenom, supprime_le, suspendu,
              (SELECT count(*)::int FROM reservation WHERE client_id = $1) AS reservations,
              (SELECT count(*)::int FROM appareil_notification WHERE utilisateur_id = $1) AS appareils
         FROM utilisateur WHERE id = $1`,
      [client.id],
    );
    expect(u.rows[0]).toMatchObject({
      telephone: null,
      prenom: null,
      suspendu: true,
      reservations: 1,
      appareils: 0,
    });
    expect(u.rows[0].supprime_le).toBeInstanceOf(Date);
    const refresh = await http()
      .post('/auth/rafraichir')
      .send({ refreshToken: client.jetons.refresh });
    expect(refresh.status).toBe(401);
    const cx = await http()
      .post('/auth/connexion')
      .send({ telephone: client.telephone, motDePasse: MDP });
    expect(cx.status).toBe(401);

    // Le compte supprimé n'apparaît plus dans le back-office ; le numéro est de nouveau libre.
    const liste = await http()
      .get(`/admin/utilisateurs?telephone=${client.telephone.slice(1)}`)
      .set(bearer(admin));
    expect(liste.body).toEqual([]);
    const re = await http()
      .post('/auth/inscription')
      .send({ telephone: client.telephone, motDePasse: MDP, prenom: 'Salma', consentement: true });
    expect(re.status).toBe(201);
    utilisateursCrees.push(re.body.utilisateur.id);
  });

  it('est réservée au client : un chauffeur reçoit 403', async () => {
    const c = await chauffeurActif();
    const r = await http().delete('/moi').set(bearer(c.jetons.acces)).send({ motDePasse: MDP });
    expect(r.status).toBe(403);
  });
});

describe('créations simultanées sur le même agrément (EF-50, verrous consultatifs)', () => {
  /** Deux dossiers différents (téléphone, CIN, permis) qui partagent le même agrément. */
  function paire(memeImmatriculation: boolean) {
    const a = dossier();
    const b = dossier();
    b.agrement = { ...a.agrement };
    if (memeImmatriculation) b.vehicule = { ...a.vehicule };
    return [a, b];
  }

  async function lancerEnMemeTemps(dossiers: ReturnType<typeof dossier>[]) {
    const reponses = await Promise.all(
      dossiers.map((d) => http().post('/admin/chauffeurs').set(bearer(admin)).send(d)),
    );
    for (const r of reponses) {
      if (r.status === 201) utilisateursCrees.push(r.body.chauffeur.utilisateurId);
    }
    return reponses;
  }

  async function compter(numeroAgrement: string) {
    const r = await pool.query<{ agrements: number; vehicules: number; liens: number }>(
      `SELECT (SELECT count(*) FROM agrement WHERE numero = $1)::int AS agrements,
              (SELECT count(*) FROM vehicule v JOIN agrement a ON a.id = v.agrement_id
                WHERE a.numero = $1)::int AS vehicules,
              (SELECT count(*) FROM chauffeur_vehicule cv
                 JOIN vehicule v ON v.id = cv.vehicule_id
                 JOIN agrement a ON a.id = v.agrement_id WHERE a.numero = $1)::int AS liens`,
      [numeroAgrement.toUpperCase()],
    );
    return r.rows[0];
  }

  it('même immatriculation : un seul agrément, un seul véhicule, deux chauffeurs reliés', async () => {
    for (let essai = 0; essai < 5; essai++) {
      const [a, b] = paire(true);
      const reponses = await lancerEnMemeTemps([a, b]);
      expect(reponses.map((r) => r.status)).toEqual([201, 201]);
      // Les deux réponses désignent le même véhicule ; une seule l'a créé.
      expect(reponses[0].body.vehicule.id).toBe(reponses[1].body.vehicule.id);
      expect(reponses.filter((r) => r.body.vehicule.existant).length).toBe(1);
      expect(reponses.filter((r) => r.body.agrement.existant).length).toBe(1);
      expect(await compter(a.agrement.numero)).toEqual({ agrements: 1, vehicules: 1, liens: 2 });
    }
  });

  it('immatriculations différentes : une création, un 409, rien de créé pour le second', async () => {
    for (let essai = 0; essai < 5; essai++) {
      const [a, b] = paire(false);
      const reponses = await lancerEnMemeTemps([a, b]);
      expect(reponses.map((r) => r.status).sort()).toEqual([201, 409]);
      const refus = reponses.find((r) => r.status === 409)!;
      expect(refus.body.message).toMatch(/autre véhicule/);
      expect(await compter(a.agrement.numero)).toEqual({ agrements: 1, vehicules: 1, liens: 1 });
      // La transaction du refus est annulée : son téléphone n'a pas de compte.
      const perdant = reponses[0].status === 409 ? a : b;
      const u = await pool.query('SELECT 1 FROM utilisateur WHERE telephone = $1', [
        international(perdant.telephone),
      ]);
      expect(u.rows).toHaveLength(0);
    }
  });
});
