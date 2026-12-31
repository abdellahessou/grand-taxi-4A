import fs from 'node:fs';
import path from 'node:path';
import { JwtService } from '@nestjs/jwt';
import { Pool, PoolClient } from 'pg';

/**
 * ENF-02 : prépare le test de charge k6 (charge/reservation.js) sur la base de l'API lancée
 * (DATABASE_URL du .env) : 10 taxis en service répartis sur les 4 lignes, 50 clients, et
 * leurs jetons d'accès dans charge/donnees.json (fichier ignoré par git).
 * Les comptes de charge ont des numéros +21269990xxxx : ils sont supprimés au début de
 * chaque préparation, ou seuls avec l'option --nettoyer.
 */

export const PREFIXE_TELEPHONE = '+21269990';
export const NB_TAXIS = 10;
export const NB_CLIENTS = 50;

const FICHIER = path.join(__dirname, '..', 'charge', 'donnees.json');

export function telephoneCharge(i: number): string {
  return `${PREFIXE_TELEPHONE}${String(i).padStart(4, '0')}`;
}

async function nettoyer(c: PoolClient): Promise<number> {
  const u = await c.query<{ id: string }>('SELECT id FROM utilisateur WHERE telephone LIKE $1', [
    `${PREFIXE_TELEPHONE}%`,
  ]);
  const ids = u.rows.map((r) => r.id);
  if (ids.length === 0) return 0;
  const ch = await c.query<{ id: string }>(
    'SELECT id FROM chauffeur WHERE utilisateur_id = ANY($1)',
    [ids],
  );
  const chIds = ch.rows.map((r) => r.id);
  const v = await c.query<{ id: string; agrement_id: string }>(
    `SELECT v.id, v.agrement_id FROM vehicule v
       JOIN chauffeur_vehicule cv ON cv.vehicule_id = v.id WHERE cv.chauffeur_id = ANY($1)`,
    [chIds],
  );
  await c.query(
    `DELETE FROM reservation
      WHERE client_id = ANY($1)
         OR service_id IN (SELECT id FROM service_taxi WHERE chauffeur_id = ANY($2))`,
    [ids, chIds],
  );
  await c.query('DELETE FROM service_taxi WHERE chauffeur_id = ANY($1)', [chIds]);
  await c.query('DELETE FROM chauffeur_vehicule WHERE chauffeur_id = ANY($1)', [chIds]);
  await c.query('DELETE FROM chauffeur WHERE id = ANY($1)', [chIds]);
  await c.query('DELETE FROM vehicule WHERE id = ANY($1)', [v.rows.map((r) => r.id)]);
  const ag = await c.query<{ titulaire_id: string }>(
    'DELETE FROM agrement WHERE id = ANY($1) RETURNING titulaire_id',
    [v.rows.map((r) => r.agrement_id)],
  );
  await c.query('DELETE FROM titulaire_agrement WHERE id = ANY($1)', [
    ag.rows.map((r) => r.titulaire_id),
  ]);
  await c.query('DELETE FROM utilisateur WHERE id = ANY($1)', [ids]);
  return ids.length;
}

async function compte(c: PoolClient, i: number, role: 'CLIENT' | 'CHAUFFEUR'): Promise<string> {
  const r = await c.query<{ id: string }>(
    `INSERT INTO utilisateur (telephone, mot_de_passe_hash, role)
     VALUES ($1, 'compte-de-charge-sans-connexion', $2) RETURNING id`,
    [telephoneCharge(i), role],
  );
  return r.rows[0].id;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  const secret = process.env.JWT_SECRET;
  if (!url || !secret) throw new Error('DATABASE_URL et JWT_SECRET sont nécessaires (voir .env)');
  const dureeS = Number(process.env.JWT_ACCES_DUREE_S ?? 900);
  // Mêmes réglages que AuthModule (HS256, charge { sub, role, typ: 'acces' }).
  const jwt = new JwtService({ secret, signOptions: { algorithm: 'HS256' } });
  const jeton = (sub: string, role: string) =>
    jwt.signAsync({ sub, role, typ: 'acces' }, { expiresIn: dureeS });

  const pool = new Pool({ connectionString: url });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const supprimes = await nettoyer(c);
    if (process.argv.includes('--nettoyer')) {
      await c.query('COMMIT');
      if (fs.existsSync(FICHIER)) fs.unlinkSync(FICHIER);
      console.log(`Données de charge supprimées : ${supprimes} comptes.`);
      return;
    }

    const lignes = await c.query<{ id: string; nom: string }>(
      'SELECT id, nom FROM ligne WHERE active ORDER BY nom',
    );
    if (lignes.rows.length === 0)
      throw new Error('Aucune ligne active : lancer npm run importer:geojson');
    const points = new Map<string, { pec: object; depose: object }>();
    for (const l of lignes.rows) {
      const a = await c.query<{ lon: number; lat: number }>(
        `SELECT ST_X(position) AS lon, ST_Y(position) AS lat
           FROM arret WHERE ligne_id = $1 AND ordre IN (2, 4) ORDER BY ordre`,
        [l.id],
      );
      points.set(l.id, { pec: a.rows[0], depose: a.rows[1] });
    }

    const taxis = [];
    for (let i = 0; i < NB_TAXIS; i++) {
      const ligne = lignes.rows[i % lignes.rows.length];
      const uid = await compte(c, i, 'CHAUFFEUR');
      const ch = await c.query<{ id: string }>(
        `INSERT INTO chauffeur (utilisateur_id, numero_permis, statut)
         VALUES ($1, $2, 'VALIDE') RETURNING id`,
        [uid, `CHARGE-${i}`],
      );
      const t = await c.query<{ id: string }>(
        `INSERT INTO titulaire_agrement (nom) VALUES ('Titulaire charge') RETURNING id`,
      );
      const a = await c.query<{ id: string }>(
        `INSERT INTO agrement (numero, titulaire_id, ville_id, statut, date_fin)
         VALUES ($1, $2, (SELECT ville_id FROM ligne WHERE id = $3), 'VALIDE', '2030-12-31')
         RETURNING id`,
        [`AG-CHARGE-${i}`, t.rows[0].id, ligne.id],
      );
      const v = await c.query<{ id: string }>(
        `INSERT INTO vehicule (immatriculation, numero_taxi, capacite, agrement_id, statut)
         VALUES ($1, $2, 6, $3, 'VALIDE') RETURNING id`,
        [`CHARGE-${i}`, String(900 + i), a.rows[0].id],
      );
      await c.query('INSERT INTO chauffeur_vehicule (chauffeur_id, vehicule_id) VALUES ($1, $2)', [
        ch.rows[0].id,
        v.rows[0].id,
      ]);
      const s = await c.query<{ id: string }>(
        // RM-11 : taxi sorti de la station, sinon toutes les demandes recevraient 409.
        `INSERT INTO service_taxi (chauffeur_id, vehicule_id, ligne_id, capacite, places_occupees,
                                   a_la_station)
         VALUES ($1, $2, $3, 6, 0, false) RETURNING id`,
        [ch.rows[0].id, v.rows[0].id, ligne.id],
      );
      taxis.push({
        serviceId: s.rows[0].id,
        ligne: ligne.nom,
        jetonChauffeur: await jeton(uid, 'CHAUFFEUR'),
        ...points.get(ligne.id),
      });
    }

    const clients = [];
    for (let i = 0; i < NB_CLIENTS; i++) {
      const uid = await compte(c, NB_TAXIS + i, 'CLIENT');
      clients.push({ jeton: await jeton(uid, 'CLIENT') });
    }
    await c.query('COMMIT');

    fs.mkdirSync(path.dirname(FICHIER), { recursive: true });
    fs.writeFileSync(FICHIER, JSON.stringify({ taxis, clients }, null, 2));
    console.log(
      `Charge prête : ${NB_TAXIS} taxis, ${NB_CLIENTS} clients (jetons valables ${dureeS} s) dans charge/donnees.json.`,
    );
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
