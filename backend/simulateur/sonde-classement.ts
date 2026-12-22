/*
 * 6-C : sonde du classement. Pendant qu'une simulation tourne (taxis en service), la sonde lance
 * des recherches aux mêmes points à intervalles réguliers et reclasse chaque liste reçue avec
 * plusieurs jeux de poids. Tous les jeux voient donc exactement les mêmes candidats, ce que les
 * simulations jumelles ne garantissent pas (leurs flottes divergent dès les premières minutes).
 *
 *   npm run mesure:classement -- [--tours 10] [--pause-s 60] [--sortie sonde.json]
 *
 * Points : sur chaque ligne active, client à 15 %, 20 %, …, 60 % du tracé ; destination 2,5 km
 * plus loin, sur le tracé ou à 400 m de côté (trajet croisé possible, HR-23). Le compte client
 * est un client du mode direct du simulateur (préfixe +212699910), sans réservation en cours.
 */
import { writeFileSync } from 'node:fs';
import {
  classerV1,
  classerV2,
  detailCout,
  Poids,
  VITESSE_MARCHE_M_S,
} from '../src/recherche/classement';
import { Api, pause } from './api';
import { CandidatApi } from './client';
import { chargerLignes, Identite, pool, signeur } from './comptes';
import { decaler, pointA } from './geometrie';

interface CandidatSonde extends CandidatApi {
  aBordS: number;
}

const JEUX: Record<string, Poids | 'v1'> = {
  v1: 'v1',
  '1;1;1': { attente: 1, aBord: 1, marche: 1 },
  '1,5;1;1,5': { attente: 1.5, aBord: 1, marche: 1.5 },
  '2;1;2': { attente: 2, aBord: 1, marche: 2 },
};

/** Temps porte-à-porte estimé du candidat (s), sans poids : marche au départ pendant l'attente. */
function porteAPorte(c: CandidatSonde): number {
  return (
    Math.max(c.etaS, c.marcheDepartM / VITESSE_MARCHE_M_S) +
    c.aBordS +
    c.marcheArriveeM / VITESSE_MARCHE_M_S
  );
}

function premier(cs: CandidatSonde[], jeu: Poids | 'v1'): CandidatSonde {
  if (jeu === 'v1') return classerV1(cs)[0];
  const notes = cs.map((c) => ({
    ...c,
    coutS: detailCout(c, c.noteChauffeur, jeu).coutS,
  }));
  return classerV2(notes)[0];
}

function lireArgs(argv: string[]) {
  const o = { tours: 10, pauseS: 60, sortie: null as string | null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--tours') o.tours = Number(argv[++i]);
    else if (argv[i] === '--pause-s') o.pauseS = Number(argv[++i]);
    else if (argv[i] === '--sortie') o.sortie = argv[++i];
    else throw new Error(`Option inconnue : ${argv[i]}`);
  }
  return o;
}

async function main(): Promise<void> {
  const o = lireArgs(process.argv.slice(2));
  const p = pool();
  const lignes = await chargerLignes(p);
  const { jwt, dureeS } = signeur();
  const r = await p.query<{ id: string }>(
    `SELECT u.id FROM utilisateur u
      WHERE u.role = 'CLIENT' AND u.telephone LIKE '+212699910%'
        AND NOT EXISTS (SELECT 1 FROM reservation x WHERE x.client_id = u.id
                          AND x.etat IN ('DEMANDEE','ACCEPTEE','EN_APPROCHE','A_BORD'))
      LIMIT 1`,
  );
  await p.end();
  if (r.rows.length === 0) throw new Error('Aucun client du simulateur : lancer la simulation');
  const qui = new Identite(r.rows[0].id, 'CLIENT', jwt, dureeS);
  const api = new Api(process.env.API_URL ?? 'http://localhost:3000');

  const stats: Record<
    string,
    { differentDeV1: number; pap: number[]; marche: number[]; croises: number }
  > = {};
  for (const k of Object.keys(JEUX))
    stats[k] = { differentDeV1: 0, pap: [], marche: [], croises: 0 };
  let recherches = 0;
  let avecChoix = 0;
  let multiLignes = 0;
  for (let tour = 0; tour < o.tours; tour++) {
    for (const l of lignes) {
      for (let f = 0.15; f <= 0.6 + 1e-9; f += 0.05) {
        const a = f * l.longueurM;
        const aDest = Math.min(l.longueurM - 100, a + 2500);
        const position = pointA(l.trace, l.cumul, a);
        for (const destination of [
          pointA(l.trace, l.cumul, aDest),
          decaler(l.trace, l.cumul, aDest, 400, 1),
        ]) {
          const rep = await api.appel<{ candidats: CandidatSonde[] }>('POST', '/recherches', qui, {
            position,
            destination,
            nbPlaces: 1,
          });
          if (rep.statut !== 200) continue;
          recherches++;
          const cs = rep.corps.candidats.filter((c) => !c.nonAJour);
          if (cs.length < 2) continue;
          avecChoix++;
          if (new Set(cs.map((c) => c.ligneId)).size > 1) multiLignes++;
          const refV1 = premier(cs, 'v1').serviceId;
          for (const [k, jeu] of Object.entries(JEUX)) {
            const c = premier(cs, jeu);
            const s = stats[k];
            if (c.serviceId !== refV1) s.differentDeV1++;
            s.pap.push(porteAPorte(c));
            s.marche.push(c.marcheDepartM + c.marcheArriveeM);
            if (c.trajetCroise) s.croises++;
          }
        }
      }
    }
    console.log(
      `tour ${tour + 1}/${o.tours} : ${recherches} recherches, ${avecChoix} avec au moins deux taxis`,
    );
    if (tour + 1 < o.tours) await pause(o.pauseS * 1000);
  }

  const moy = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0);
  const p90 = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(0.9 * (x.length - 1))] ?? 0;
  const bilan = Object.entries(stats).map(([k, s]) => ({
    jeu: k,
    premierDifferentDeV1Pct: Math.round((1000 * s.differentDeV1) / (avecChoix || 1)) / 10,
    porteAPorteMoyenneMin: Math.round((moy(s.pap) / 60) * 100) / 100,
    porteAPorteP90Min: Math.round((p90(s.pap) / 60) * 100) / 100,
    marcheMoyenneM: Math.round(moy(s.marche)),
    croisesPct: Math.round((1000 * s.croises) / (avecChoix || 1)) / 10,
  }));
  console.log(
    `\nSonde du classement : ${recherches} recherches, ${avecChoix} avec au moins deux taxis à jour, ` +
      `${multiLignes} avec au moins deux lignes`,
  );
  for (const b of bilan) {
    console.log(
      `  ${b.jeu.padEnd(10)} premier différent de V1 ${b.premierDifferentDeV1Pct} % ; porte-à-porte estimé ` +
        `moyenne ${b.porteAPorteMoyenneMin} min, p90 ${b.porteAPorteP90Min} ; marche ${b.marcheMoyenneM} m ; ` +
        `trajets croisés ${b.croisesPct} %`,
    );
  }
  if (o.sortie) {
    writeFileSync(o.sortie, JSON.stringify({ recherches, avecChoix, multiLignes, bilan }, null, 2));
  }
}

main().catch((err: Error) => {
  console.error(`Erreur : ${err.message}`);
  process.exit(1);
});
