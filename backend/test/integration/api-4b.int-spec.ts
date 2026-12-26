import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurerApp } from '../../src/app.setup';
import { JetonsService } from '../../src/auth/jetons.service';
import { importerDossier, lireBbox } from '../../scripts/importer-geojson';

/*
 * Tests de la partie 4B contre PostGIS et Redis réels. Les comptes créés utilisent des
 * numéros et immatriculations aléatoires, puis sont supprimés dans afterAll.
 */

const RACINE = path.join(__dirname, '..', '..');
const TSX = path.join(RACINE, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const MDP = 'motdepasse-test-4b';

let pool: Pool;
let app: INestApplication;
const telephonesCrees: string[] = [];
const lignesCreees: string[] = [];

const http = () => request(app.getHttpServer());
const bearer = (jeton: string) => ({ Authorization: `Bearer ${jeton}` });

function nouveauTelephone(): string {
  const t = `06${String(randomInt(0, 1e8)).padStart(8, '0')}`;
  telephonesCrees.push(`+212${t.slice(1)}`);
  return t;
}

const suffixe = () => String(randomInt(0, 1e6)).padStart(6, '0');

async function creerApp(sansLimite: boolean): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (sansLimite) {
    // La limite de D9a (5 requêtes/min) est testée à part, sur une application dédiée.
    builder = builder.overrideGuard(ThrottlerGuard).useValue({ canActivate: () => true });
  }
  const module = await builder.compile();
  const a = module.createNestApplication();
  configurerApp(a);
  await a.init();
  return a;
}

/** Compte du back-office créé par le vrai script npm run creer:admin. */
async function compteBackoffice(role: 'ADMIN' | 'SUPPORT'): Promise<string> {
  const tel = nouveauTelephone();
  execFileSync(process.execPath, [TSX, 'scripts/creer-admin.ts', role, tel, MDP], {
    cwd: RACINE,
    env: process.env,
    stdio: 'pipe',
  });
  const r = await http().post('/auth/connexion').send({ telephone: tel, motDePasse: MDP });
  expect(r.status).toBe(200);
  return r.body.jetons.acces as string;
}

/** EF-49 (6-A) : prénom et consentement obligatoires. */
const inscription = (telephone: string) => ({
  telephone,
  motDePasse: MDP,
  prenom: 'Salma',
  consentement: true,
});

async function inscrireClient() {
  const telephone = nouveauTelephone();
  const r = await http().post('/auth/inscription').send(inscription(telephone));
  expect(r.status).toBe(201);
  return { telephone, id: r.body.utilisateur.id as string, jetons: r.body.jetons };
}

/** EF-50 (6-A) : formulaire du back-office (RM-19), D2 a pour le titulaire et la date. */
function dossierChauffeur(o: { immat: string; agrement: string; dateFin?: string }) {
  return {
    prenom: 'Hassan',
    nom: 'Test',
    cin: `AB${suffixe()}`,
    telephone: nouveauTelephone(),
    permisConfiance: { numero: `P-${suffixe()}`, dateFin: '2030-12-31' },
    agrement: {
      numero: o.agrement,
      titulaireNom: 'Titulaire Test',
      dateFin: o.dateFin ?? '2030-12-31',
      ville: 'Rabat',
    },
    vehicule: { immatriculation: o.immat, numeroTaxi: '123' },
  };
}

/**
 * 6-A : l'ADMIN crée le compte (RM-19), puis le chauffeur se connecte avec le mot de passe
 * temporaire et le remplace (EF-51), comme dans l'app. Renvoie les jetons utilisables.
 */
async function creerChauffeur(adminAcces: string, dossier: ReturnType<typeof dossierChauffeur>) {
  const c = await http().post('/admin/chauffeurs').set(bearer(adminAcces)).send(dossier);
  expect(c.status).toBe(201);
  const connexion = await http()
    .post('/auth/connexion')
    .send({ telephone: dossier.telephone, motDePasse: c.body.motDePasseTemporaire });
  expect(connexion.status).toBe(200);
  const m = await http()
    .patch('/moi/mot-de-passe')
    .set(bearer(connexion.body.jetons.acces))
    .send({ ancien: c.body.motDePasseTemporaire, nouveau: MDP });
  expect(m.status).toBe(200);
  return { ...c.body, jetons: m.body.jetons };
}

async function idLigne(nom: string): Promise<string> {
  const r = await pool.query<{ id: string }>('SELECT id FROM ligne WHERE nom = $1', [nom]);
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
  app = await creerApp(true);
});

afterAll(async () => {
  if (pool) {
    const u = await pool.query<{ id: string }>(
      'SELECT id FROM utilisateur WHERE telephone = ANY($1)',
      [telephonesCrees],
    );
    const ids = u.rows.map((r) => r.id);
    // Les refresh tokens des comptes de test ne doivent pas rester 30 jours dans Redis.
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
      'DELETE FROM reservation WHERE service_id IN (SELECT id FROM service_taxi WHERE chauffeur_id = ANY($1))',
      [chIds],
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
    await pool.query('DELETE FROM utilisateur WHERE id = ANY($1)', [ids]);
    await pool.query('DELETE FROM ligne WHERE id = ANY($1)', [lignesCreees]);
    await pool.end();
  }
});

describe('authentification (EF-01, D2a, D3a)', () => {
  it('inscrit un client, normalise son numéro et le connecte tout de suite', async () => {
    const tel = nouveauTelephone();
    const r = await http()
      .post('/auth/inscription')
      .send(inscription(tel.replace(/(\d\d)/g, '$1 ').trim()));
    expect(r.status).toBe(201);
    expect(r.body.utilisateur).toMatchObject({ telephone: `+212${tel.slice(1)}`, role: 'CLIENT' });
    expect(r.body.jetons.acces).toEqual(expect.any(String));
    expect(r.body.jetons.refresh).toEqual(expect.any(String));
    expect(r.body.jetons.accesExpireDansS).toBe(900);
  });

  it('refuse un numéro déjà inscrit, même écrit autrement (409)', async () => {
    const { telephone } = await inscrireClient();
    const r = await http()
      .post('/auth/inscription')
      .send(inscription(`+212${telephone.slice(1)}`));
    expect(r.status).toBe(409);
  });

  it('refuse un numéro non marocain et un champ inconnu (400)', async () => {
    const a = await http().post('/auth/inscription').send(inscription('+33612345678'));
    expect(a.status).toBe(400);
    const b = await http()
      .post('/auth/inscription')
      .send({ ...inscription('0612345678'), role: 'ADMIN' });
    expect(b.status).toBe(400);
  });

  it('connecte avec le bon mot de passe et refuse un mauvais (401)', async () => {
    const { telephone } = await inscrireClient();
    const ok = await http().post('/auth/connexion').send({ telephone, motDePasse: MDP });
    expect(ok.status).toBe(200);
    const ko = await http().post('/auth/connexion').send({ telephone, motDePasse: 'mauvais-mdp' });
    expect(ko.status).toBe(401);
  });

  it('fait tourner le refresh token : un jeton déjà utilisé est refusé (401)', async () => {
    const { jetons } = await inscrireClient();
    const r1 = await http().post('/auth/rafraichir').send({ refreshToken: jetons.refresh });
    expect(r1.status).toBe(200);
    expect(r1.body.refresh).not.toBe(jetons.refresh);
    const r2 = await http().post('/auth/rafraichir').send({ refreshToken: jetons.refresh });
    expect(r2.status).toBe(401);
    const r3 = await http().post('/auth/rafraichir').send({ refreshToken: r1.body.refresh });
    expect(r3.status).toBe(200);
  });

  it('révoque le refresh token à la déconnexion', async () => {
    const { jetons } = await inscrireClient();
    const d = await http().post('/auth/deconnexion').send({ refreshToken: jetons.refresh });
    expect(d.status).toBe(204);
    const r = await http().post('/auth/rafraichir').send({ refreshToken: jetons.refresh });
    expect(r.status).toBe(401);
  });

  it('refuse une route protégée sans jeton (401) ou avec un refresh token à la place (401)', async () => {
    expect((await http().get('/lignes')).status).toBe(401);
    const { jetons } = await inscrireClient();
    expect((await http().get('/lignes').set(bearer(jetons.refresh))).status).toBe(401);
  });
});

describe('rôles (RolesGarde)', () => {
  it('refuse à un client le back-office et le démarrage de service (403)', async () => {
    const { jetons } = await inscrireClient();
    expect((await http().get('/admin/chauffeurs').set(bearer(jetons.acces))).status).toBe(403);
    const s = await http()
      .post('/services')
      .set(bearer(jetons.acces))
      .send({ vehiculeId: crypto.randomUUID(), ligneId: crypto.randomUUID(), placesLibres: 2 });
    expect(s.status).toBe(403);
  });
});

describe('création des comptes chauffeurs par l’ADMIN (EF-50, RM-14, RM-19, D4a)', () => {
  let admin: string;
  beforeAll(async () => {
    admin = await compteBackoffice('ADMIN');
  });
  const creer = (d: ReturnType<typeof dossierChauffeur>) =>
    http().post('/admin/chauffeurs').set(bearer(admin)).send(d);

  it("relie un second chauffeur au véhicule et à l'agrément existants, sans doublon", async () => {
    const immat = `T4B-${suffixe()}`;
    const agrement = `AG-${suffixe()}`;
    const a = await creer(dossierChauffeur({ immat, agrement }));
    expect(a.status).toBe(201);
    // RM-19 et D1 a : tout est validé dès la création.
    expect(a.body.chauffeur.statut).toBe('VALIDE');
    expect(a.body.vehicule).toMatchObject({
      immatriculation: immat,
      existant: false,
      statut: 'VALIDE',
    });
    expect(a.body.agrement).toMatchObject({ numero: agrement, existant: false, statut: 'VALIDE' });

    // Même taxi, saisi en minuscules pour le second chauffeur.
    const b = await creer(
      dossierChauffeur({ immat: immat.toLowerCase(), agrement: agrement.toLowerCase() }),
    );
    expect(b.status).toBe(201);
    expect(b.body.vehicule).toMatchObject({ id: a.body.vehicule.id, existant: true });
    expect(b.body.agrement).toMatchObject({ id: a.body.agrement.id, existant: true });

    const n = await pool.query<{ v: number; a: number; liens: number }>(
      `SELECT (SELECT count(*)::int FROM vehicule WHERE immatriculation = $1) AS v,
              (SELECT count(*)::int FROM agrement WHERE numero = $2) AS a,
              (SELECT count(*)::int FROM chauffeur_vehicule WHERE vehicule_id = $3) AS liens`,
      [immat, agrement, a.body.vehicule.id],
    );
    expect(n.rows[0]).toEqual({ v: 1, a: 1, liens: 2 });
  });

  it('refuse un agrément déjà associé à une autre immatriculation (409)', async () => {
    const agrement = `AG-${suffixe()}`;
    await creer(dossierChauffeur({ immat: `T4B-${suffixe()}`, agrement }));
    const r = await creer(dossierChauffeur({ immat: `T4B-${suffixe()}`, agrement }));
    expect(r.status).toBe(409);
  });

  it("refuse une immatriculation connue avec un autre numéro d'agrément (409)", async () => {
    const immat = `T4B-${suffixe()}`;
    await creer(dossierChauffeur({ immat, agrement: `AG-${suffixe()}` }));
    const r = await creer(dossierChauffeur({ immat, agrement: `AG-${suffixe()}` }));
    expect(r.status).toBe(409);
  });
});

describe('service taxi (EF-15, EF-23, EF-26, RM-13, D7a)', () => {
  let admin: string;
  let chauffeur: { acces: string; vehiculeId: string; chauffeurId: string; agrementId: string };
  let agdal: string;
  let babChellah: string;

  beforeAll(async () => {
    admin = await compteBackoffice('ADMIN');
    const r = {
      body: await creerChauffeur(
        admin,
        dossierChauffeur({ immat: `T4B-${suffixe()}`, agrement: `AG-${suffixe()}` }),
      ),
    };
    chauffeur = {
      acces: r.body.jetons.acces,
      vehiculeId: r.body.vehicule.id,
      chauffeurId: r.body.chauffeur.id,
      agrementId: r.body.agrement.id,
    };
    agdal = await idLigne('Agdal → Hay Riad');
    babChellah = await idLigne('Bab Chellah → Hay Riad');
  });

  const demarrer = (acces: string, vehiculeId: string, ligneId: string, placesLibres = 3) =>
    http().post('/services').set(bearer(acces)).send({ vehiculeId, ligneId, placesLibres });

  it('refuse le service dès que chauffeur, véhicule ou agrément n’est plus validé (403)', async () => {
    // 6-A : tout est VALIDE à la création (RM-19, D1 a) ; on retire la validation une à une.
    const etapes: [string, string][] = [
      ['chauffeurs', chauffeur.chauffeurId],
      ['vehicules', chauffeur.vehiculeId],
      ['agrements', chauffeur.agrementId],
    ];
    for (const [objet, id] of etapes) {
      const r = await http()
        .patch(`/admin/${objet}/${id}/statut`)
        .set(bearer(admin))
        .send({ statut: 'REFUSE' });
      expect(r.status).toBe(200);
      const refus = await demarrer(chauffeur.acces, chauffeur.vehiculeId, agdal);
      expect(refus.status).toBe(403);
      const v = await http()
        .patch(`/admin/${objet}/${id}/statut`)
        .set(bearer(admin))
        .send({ statut: 'VALIDE' });
      expect(v.status).toBe(200);
      expect(v.body.statut).toBe('VALIDE');
    }
  });

  it("liste le dossier complet du chauffeur pour l'administrateur", async () => {
    const r = await http().get('/admin/chauffeurs?statut=VALIDE').set(bearer(admin));
    expect(r.status).toBe(200);
    const d = (
      r.body as { id: string; vehicules: { id: string; agrement: { id: string } }[] }[]
    ).find((c) => c.id === chauffeur.chauffeurId);
    expect(d?.vehicules[0]).toMatchObject({
      id: chauffeur.vehiculeId,
      agrement: { id: chauffeur.agrementId, statut: 'VALIDE' },
    });
  });

  it('refuse plus de places libres que la capacité (400)', async () => {
    expect((await demarrer(chauffeur.acces, chauffeur.vehiculeId, agdal, 7)).status).toBe(400);
  });

  it('démarre le service avec places occupées = capacité − places libres', async () => {
    const r = await demarrer(chauffeur.acces, chauffeur.vehiculeId, agdal, 2);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      ligneId: agdal,
      capacite: 6,
      placesOccupees: 4,
      placesReservees: 0,
      placesLibres: 2,
      aLaStation: true,
      fin: null,
    });
    const c = await http().get('/services/courant').set(bearer(chauffeur.acces));
    expect(c.status).toBe(200);
    expect(c.body.id).toBe(r.body.id);
  });

  it('refuse un second service pour le même chauffeur (409)', async () => {
    expect((await demarrer(chauffeur.acces, chauffeur.vehiculeId, agdal)).status).toBe(409);
  });

  it('refuse le même véhicule à un second chauffeur pendant le service (409)', async () => {
    const immat = (
      await pool.query<{ immatriculation: string; numero: string }>(
        `SELECT v.immatriculation, a.numero FROM vehicule v JOIN agrement a ON a.id = v.agrement_id
          WHERE v.id = $1`,
        [chauffeur.vehiculeId],
      )
    ).rows[0];
    const b = await creerChauffeur(
      admin,
      dossierChauffeur({ immat: immat.immatriculation, agrement: immat.numero }),
    );
    const r = await demarrer(b.jetons.acces, chauffeur.vehiculeId, agdal);
    expect(r.status).toBe(409);
    expect(r.body.message).toMatch(/déjà en service/);
  });

  it('change de ligne en un geste, mais pas vers une ligne désactivée (409)', async () => {
    const ok = await http()
      .patch('/services/courant/ligne')
      .set(bearer(chauffeur.acces))
      .send({ ligneId: babChellah });
    expect(ok.status).toBe(200);
    expect(ok.body.ligneId).toBe(babChellah);

    await pool.query('UPDATE ligne SET active = false WHERE id = $1', [agdal]);
    try {
      const ko = await http()
        .patch('/services/courant/ligne')
        .set(bearer(chauffeur.acces))
        .send({ ligneId: agdal });
      expect(ko.status).toBe(409);
    } finally {
      await pool.query('UPDATE ligne SET active = true WHERE id = $1', [agdal]);
    }
  });

  it('refuse changement de ligne et fin de service pendant une réservation (409), puis termine', async () => {
    const client = await inscrireClient();
    const service = await http().get('/services/courant').set(bearer(chauffeur.acces));
    const resa = await pool.query<{ id: string }>(
      `INSERT INTO reservation (client_id, service_id, nb_places, point_prise_en_charge, point_depose,
                                abscisse_pec_m, abscisse_depose_m, cle_idempotence, expire_le)
       VALUES ($1, $2, 1, ST_SetSRID(ST_MakePoint(-6.856, 33.9925), 4326),
               ST_SetSRID(ST_MakePoint(-6.872, 33.959), 4326), 900, 6000, gen_random_uuid(),
               now() + interval '30 seconds')
       RETURNING id`,
      [client.id, service.body.id],
    );
    const ligne = await http()
      .patch('/services/courant/ligne')
      .set(bearer(chauffeur.acces))
      .send({ ligneId: agdal });
    expect(ligne.status).toBe(409);
    const fin = await http().post('/services/courant/fin').set(bearer(chauffeur.acces));
    expect(fin.status).toBe(409);

    await pool.query(
      "UPDATE reservation SET etat = 'ANNULEE', motif_annulation = 'CLIENT' WHERE id = $1",
      [resa.rows[0].id],
    );
    const fin2 = await http().post('/services/courant/fin').set(bearer(chauffeur.acces));
    expect(fin2.status).toBe(200);
    expect(fin2.body.fin).not.toBeNull();
    expect((await http().get('/services/courant').set(bearer(chauffeur.acces))).status).toBe(404);
  });

  it('refuse le service avec un agrément expiré (403)', async () => {
    // 6-A : la création refuse un agrément déjà expiré ; il expire donc après la création.
    const r = {
      body: await creerChauffeur(
        admin,
        dossierChauffeur({ immat: `T4B-${suffixe()}`, agrement: `AG-${suffixe()}` }),
      ),
    };
    await pool.query("UPDATE agrement SET date_fin = '2020-01-01' WHERE id = $1", [
      r.body.agrement.id,
    ]);
    const s = await demarrer(r.body.jetons.acces, r.body.vehicule.id, agdal);
    expect(s.status).toBe(403);
    expect(s.body.message).toMatch(/expiré/);
  });
});

describe('suspension (EF-32)', () => {
  it('le support suspend un client : connexion 403, refresh 401, jeton d’accès encore valable', async () => {
    const support = await compteBackoffice('SUPPORT');
    const client = await inscrireClient();
    const s = await http()
      .patch(`/admin/utilisateurs/${client.id}/suspension`)
      .set(bearer(support))
      .send({ suspendu: true });
    expect(s.status).toBe(200);
    expect(s.body.suspendu).toBe(true);

    const c = await http()
      .post('/auth/connexion')
      .send({ telephone: client.telephone, motDePasse: MDP });
    expect(c.status).toBe(403);
    const r = await http().post('/auth/rafraichir').send({ refreshToken: client.jetons.refresh });
    expect(r.status).toBe(401);
    // Limite acceptée (README) : le jeton d'accès reste valable jusqu'à son expiration.
    expect((await http().get('/lignes').set(bearer(client.jetons.acces))).status).toBe(200);

    await http()
      .patch(`/admin/utilisateurs/${client.id}/suspension`)
      .set(bearer(support))
      .send({ suspendu: false });
    const c2 = await http()
      .post('/auth/connexion')
      .send({ telephone: client.telephone, motDePasse: MDP });
    expect(c2.status).toBe(200);
  });

  it('refuse de suspendre un administrateur (403) et refuse la suspension à un client (403)', async () => {
    const support = await compteBackoffice('SUPPORT');
    const adminTel = nouveauTelephone();
    execFileSync(process.execPath, [TSX, 'scripts/creer-admin.ts', 'ADMIN', adminTel, MDP], {
      cwd: RACINE,
      env: process.env,
      stdio: 'pipe',
    });
    const adminId = (
      await pool.query<{ id: string }>('SELECT id FROM utilisateur WHERE telephone = $1', [
        `+212${adminTel.slice(1)}`,
      ])
    ).rows[0].id;
    const r = await http()
      .patch(`/admin/utilisateurs/${adminId}/suspension`)
      .set(bearer(support))
      .send({ suspendu: true });
    expect(r.status).toBe(403);

    const client = await inscrireClient();
    const r2 = await http()
      .patch(`/admin/utilisateurs/${adminId}/suspension`)
      .set(bearer(client.jetons.acces))
      .send({ suspendu: true });
    expect(r2.status).toBe(403);
  });
});

describe('lignes (EF-03, EF-28)', () => {
  it('liste les lignes actives et donne le tracé avec les arrêts dans l’ordre', async () => {
    const { jetons } = await inscrireClient();
    const l = await http().get('/lignes').set(bearer(jetons.acces));
    expect(l.status).toBe(200);
    const noms = (l.body as { nom: string }[]).map((x) => x.nom);
    expect(noms).toEqual(
      expect.arrayContaining([
        'Agdal → Hay Riad',
        'Hay Riad → Agdal',
        'Bab Chellah → Hay Riad',
        'Hay Riad → Bab Chellah',
      ]),
    );

    const d = await http()
      .get(`/lignes/${await idLigne('Agdal → Hay Riad')}`)
      .set(bearer(jetons.acces));
    expect(d.status).toBe(200);
    expect(d.body.trace.type).toBe('LineString');
    expect(d.body.tarifDh).toBe(6);
    expect(d.body.arrets).toHaveLength(5);
    expect(d.body.arrets.map((a: { ordre: number }) => a.ordre)).toEqual([1, 2, 3, 4, 5]);
  });

  it('importe une ligne GeoJSON, la réimporte sans doublon, puis la masque aux clients', async () => {
    const admin = await compteBackoffice('ADMIN');
    const { jetons } = await inscrireClient();
    const geo = JSON.parse(
      fs.readFileSync(path.join(RACINE, 'data', 'geojson', 'agdal-hay-riad.geojson'), 'utf8'),
    );
    const nom = `Ligne test 4B ${suffixe()}`;
    for (const f of geo.features) if (f.geometry.type === 'LineString') f.properties.ligne = nom;

    const a = await http().post('/admin/lignes').set(bearer(admin)).send(geo);
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ nom, arrets: 5, cree: true });
    lignesCreees.push(a.body.id);
    const b = await http().post('/admin/lignes').set(bearer(admin)).send(geo);
    expect(b.status).toBe(201);
    expect(b.body).toMatchObject({ id: a.body.id, cree: false });

    const p = await http()
      .patch(`/admin/lignes/${a.body.id}`)
      .set(bearer(admin))
      .send({ active: false });
    expect(p.status).toBe(200);
    expect((await http().get(`/lignes/${a.body.id}`).set(bearer(jetons.acces))).status).toBe(404);
    expect((await http().get(`/lignes/${a.body.id}`).set(bearer(admin))).status).toBe(200);
  });

  it('refuse un GeoJSON invalide (400) et un import par un non-admin (403)', async () => {
    const admin = await compteBackoffice('ADMIN');
    const r = await http()
      .post('/admin/lignes')
      .set(bearer(admin))
      .send({ type: 'FeatureCollection', features: [] });
    expect(r.status).toBe(400);
    const { jetons } = await inscrireClient();
    expect((await http().post('/admin/lignes').set(bearer(jetons.acces)).send({})).status).toBe(
      403,
    );
  });
});

describe('limite de débit sur /auth (D9a)', () => {
  it('répond 429 à la 6e tentative de connexion dans la minute', async () => {
    const limite = await creerApp(false);
    try {
      const statuts: number[] = [];
      let message = '';
      for (let i = 0; i < 6; i++) {
        const r = await request(limite.getHttpServer())
          .post('/auth/connexion')
          .send({ telephone: '0699999999', motDePasse: 'mauvais-mdp' });
        statuts.push(r.status);
        message = r.body.message;
      }
      expect(statuts.slice(0, 5).every((s) => s === 401)).toBe(true);
      expect(statuts[5]).toBe(429);
      // Affiché tel quel par les apps et le back-office.
      expect(message).toBe('Trop de tentatives. Attendez une minute.');
    } finally {
      await limite.close();
    }
  });
});
