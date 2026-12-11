import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { chargerLignes, creerCompte, creerTaxi, nettoyer, PREFIXE_HISTORIQUE } from './comptes';
import {
  demandesParHeure,
  entre,
  estFerie,
  generateur,
  poisson,
  tirerIssue,
  tirerPlaces,
  transitions,
  verifierPeriodeGmt,
} from './modele';
import { nombreTaxis, Options } from './options';

/*
 * Mode historique (EF-48) : génère en quelques secondes des semaines de réservations
 * terminées, écrites directement dans PostgreSQL, pour entraîner et évaluer le module IA
 * (S11–S12). Il ne passe pas par l'API : rejouer 28 jours en temps réel est impossible, et ces
 * lignes ne sont jamais vivantes (aucun état dans Redis, services fermés).
 *
 * Hypothèses propres à ce mode (en plus de celles de modele.ts) :
 * - heure légale GMT (UTC+0) toute l'année, sans changement pendant le ramadan (décret
 *   n° 2.26.530, en vigueur depuis le 20/09/2026) : heure locale = heure UTC. Une période qui
 *   commence avant le 20/09/2026 est refusée (voir verifierPeriodeGmt) ;
 * - un service par taxi et par jour, de 05:00 à 01:00 le lendemain, sur une ligne fixe ; aucune
 *   demande n'est générée entre 01:00 et 05:00 (pas de taxi en service) ;
 * - l'historique ne rejoue pas l'occupation des taxis : deux réservations d'un même service
 *   peuvent se chevaucher au-delà de 6 places. Seule la demande (EF-48) est exploitée.
 */

const MINUTE_MS = 60_000;
const CRENEAU_MIN = 15;
/** Fenêtre de service : de 05:00 (300 min) à 01:00 le lendemain (1500 min). */
const SERVICE_DEBUT_MIN = 5 * 60;
const SERVICE_FIN_MIN = 25 * 60;

export async function genererHistorique(p: Pool, o: Options): Promise<void> {
  const debutChrono = Date.now();
  const rng = generateur(o.graine);
  const aujourdhui = new Date();
  const premier = o.debut
    ? Date.parse(`${o.debut}T00:00:00Z`)
    : Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth(), aujourdhui.getUTCDate()) -
      o.jours * 86_400_000;
  verifierPeriodeGmt(premier);

  const supprimes = await nettoyer(p, PREFIXE_HISTORIQUE);
  if (supprimes > 0) console.log(`Ancien historique supprimé (${supprimes} comptes).`);
  const lignes = await chargerLignes(p);
  const nbTaxis = nombreTaxis(o, lignes.length);

  // Comptes : taxis répartis sur les lignes (comme le mode direct), o.clients clients.
  const c = await p.connect();
  const parEtat: Record<string, number> = {};
  const parLigne = new Map<string, number>();
  let total = 0;
  try {
    await c.query('BEGIN');
    const taxis: { chauffeurId: string; vehiculeId: string; ligneId: string }[] = [];
    for (let i = 0; i < nbTaxis; i++) {
      const ligne = lignes[i % lignes.length];
      const t = await creerTaxi(c, PREFIXE_HISTORIQUE, i, ligne.id, false);
      taxis.push({ chauffeurId: t.chauffeurId, vehiculeId: t.vehiculeId, ligneId: ligne.id });
    }
    const clients: string[] = [];
    for (let j = 0; j < o.clients; j++) {
      clients.push(await creerCompte(c, PREFIXE_HISTORIQUE, nbTaxis + j, 'CLIENT'));
    }

    for (let d = 0; d < o.jours; d++) {
      const jour = premier + d * 86_400_000;
      const date = (m: number) => new Date(jour + m * MINUTE_MS).toISOString();

      // Services fermés du jour, un par taxi.
      const services = await c.query<{ id: string; ligne_id: string }>(
        `INSERT INTO service_taxi (chauffeur_id, vehicule_id, ligne_id, capacite, places_occupees,
                                   a_la_station, debut, fin)
         SELECT x.ch, x.ve, x.li, 6, 0, false, $4::timestamptz, $5::timestamptz
           FROM unnest($1::uuid[], $2::uuid[], $3::uuid[]) AS x(ch, ve, li)
         RETURNING id, ligne_id`,
        [
          taxis.map((t) => t.chauffeurId),
          taxis.map((t) => t.vehiculeId),
          taxis.map((t) => t.ligneId),
          date(SERVICE_DEBUT_MIN),
          date(SERVICE_FIN_MIN),
        ],
      );

      const r = {
        id: [] as string[],
        client: [] as string[],
        service: [] as string[],
        nb: [] as number[],
        etat: [] as string[],
        motif: [] as (string | null)[],
        fPec: [] as number[],
        fDep: [] as number[],
        demandee: [] as string[],
        terminee: [] as (string | null)[],
      };
      const tr = {
        id: [] as string[],
        de: [] as (string | null)[],
        vers: [] as string[],
        acteur: [] as string[],
        t: [] as string[],
      };

      for (const ligne of lignes) {
        const servicesLigne = services.rows.filter((s) => s.ligne_id === ligne.id);
        if (servicesLigne.length === 0) continue;
        for (let m = SERVICE_DEBUT_MIN; m < SERVICE_FIN_MIN; m += CRENEAU_MIN) {
          // Jour réel du créneau (après minuit, c'est le lendemain : samedi, dimanche, férié).
          const instant = new Date(jour + m * MINUTE_MS);
          const lambda =
            (demandesParHeure(m % 1440, instant.getUTCDay(), estFerie(instant)) * CRENEAU_MIN) / 60;
          const n = poisson(lambda, rng);
          for (let k = 0; k < n; k++) {
            const t0 = jour + (m + entre(rng, 0, CRENEAU_MIN)) * MINUTE_MS;
            const fPec = entre(rng, 0.15, 0.6);
            const maxDep = 1 - 100 / ligne.longueurM;
            const minDep = fPec + 1000 / ligne.longueurM;
            if (minDep > maxDep) continue;
            const fDep = entre(rng, minDep, maxDep);
            const issue = tirerIssue(rng);
            const { liste, termineeLe } = transitions(
              issue,
              t0,
              (fDep - fPec) * ligne.longueurM,
              rng,
            );
            const id = randomUUID();
            r.id.push(id);
            r.client.push(clients[Math.floor(rng() * clients.length)]);
            r.service.push(servicesLigne[Math.floor(rng() * servicesLigne.length)].id);
            r.nb.push(tirerPlaces(rng));
            r.etat.push(issue);
            r.motif.push(issue === 'ANNULEE' ? 'CLIENT' : null);
            r.fPec.push(fPec);
            r.fDep.push(fDep);
            r.demandee.push(new Date(t0).toISOString());
            r.terminee.push(termineeLe === null ? null : new Date(termineeLe).toISOString());
            for (const x of liste) {
              tr.id.push(id);
              tr.de.push(x.de);
              tr.vers.push(x.vers);
              tr.acteur.push(x.acteur);
              tr.t.push(new Date(x.t).toISOString());
            }
            parEtat[issue] = (parEtat[issue] ?? 0) + 1;
            parLigne.set(ligne.nom, (parLigne.get(ligne.nom) ?? 0) + 1);
            total++;
          }
        }
      }

      // Une requête par table et par jour. Points et abscisses calculés par PostGIS, comme
      // à la création d'une réservation par l'API (D4c).
      await c.query(
        `INSERT INTO reservation (id, client_id, service_id, nb_places, etat, motif_annulation,
                                  point_prise_en_charge, point_depose, abscisse_pec_m,
                                  abscisse_depose_m, cle_idempotence, demandee_le, expire_le,
                                  terminee_le)
         SELECT x.id, x.client, x.service, x.nb, x.etat::etat_reservation,
                x.motif::motif_annulation,
                ST_LineInterpolatePoint(l.trace, x.f_pec), ST_LineInterpolatePoint(l.trace, x.f_dep),
                round(x.f_pec * l.longueur_m)::int, round(x.f_dep * l.longueur_m)::int,
                gen_random_uuid(), x.demandee, x.demandee + interval '30 seconds', x.terminee
           FROM unnest($1::uuid[], $2::uuid[], $3::uuid[], $4::int[], $5::text[], $6::text[],
                       $7::float8[], $8::float8[], $9::timestamptz[], $10::timestamptz[])
                AS x(id, client, service, nb, etat, motif, f_pec, f_dep, demandee, terminee)
           JOIN service_taxi s ON s.id = x.service
           JOIN ligne l ON l.id = s.ligne_id`,
        [r.id, r.client, r.service, r.nb, r.etat, r.motif, r.fPec, r.fDep, r.demandee, r.terminee],
      );
      await c.query(
        `INSERT INTO transition_etat (reservation_id, de, vers, acteur, horodatage)
         SELECT x.id, x.de::etat_reservation, x.vers::etat_reservation, x.acteur, x.t
           FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::timestamptz[])
                AS x(id, de, vers, acteur, t)`,
        [tr.id, tr.de, tr.vers, tr.acteur, tr.t],
      );
    }
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }

  const du = new Date(premier).toISOString().slice(0, 10);
  const au = new Date(premier + (o.jours - 1) * 86_400_000).toISOString().slice(0, 10);
  console.log(`Historique généré du ${du} au ${au} (${o.jours} jours, graine ${o.graine}) :`);
  console.log(`  ${total} réservations, ${nbTaxis} taxis, ${o.clients} clients`);
  for (const [etat, n] of Object.entries(parEtat).sort()) console.log(`  ${etat} : ${n}`);
  for (const [nom, n] of [...parLigne].sort()) console.log(`  ${nom} : ${n}`);
  console.log(`  durée : ${((Date.now() - debutChrono) / 1000).toFixed(1)} s`);
}
