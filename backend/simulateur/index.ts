import { Pool } from 'pg';
import { Api, pause } from './api';
import { ClientSimule } from './client';
import {
  chargerLignes,
  creerCompte,
  creerTaxi,
  Identite,
  nettoyer,
  pool,
  PREFIXE_DIRECT,
  PREFIXE_SIMULATEUR,
  signeur,
  TaxiCree,
} from './comptes';
import { Contexte, Horloge, statistiquesVides } from './contexte';
import { demo } from './demo';
import { genererHistorique } from './historique';
import { demandesParHeure, estFerie, generateur, lireHeure, poisson } from './modele';
import { lireOptions, nombreTaxis, Options } from './options';
import { TaxiSimule } from './taxi';

/*
 * Simulateur de flotte (D13d, EF-46 à EF-48). Quatre modes :
 *   npm run simulateur                      mode direct : taxis et clients virtuels sur l'API
 *   npm run simulateur -- --demo [--absent] scénario de soutenance, ETA OSRM vérifiée
 *   npm run simulateur -- --historique      historique pour le module IA, écrit en base
 *   npm run simulateur -- --nettoyer        supprime tout ce que le simulateur a créé
 * Options : voir options.ts et simulateur/README.md.
 */

const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.floor(minutes % 60)).padStart(2, '0')}`;

async function direct(p: Pool, o: Options): Promise<void> {
  const api = new Api(process.env.API_URL ?? 'http://localhost:3000');
  const supprimes = await nettoyer(p, PREFIXE_DIRECT);
  if (supprimes > 0) console.log(`Simulation précédente supprimée (${supprimes} comptes).`);
  const lignes = await chargerLignes(p);
  const nbTaxis = nombreTaxis(o, lignes.length);
  const { jwt, dureeS } = signeur();

  // Comptes créés en SQL (l'inscription par l'API est limitée à 5/min, D9a) ; les services,
  // eux, sont ouverts par l'API comme le ferait l'app chauffeur.
  const c = await p.connect();
  const crees: TaxiCree[] = [];
  const clientsIds: string[] = [];
  try {
    await c.query('BEGIN');
    for (let i = 0; i < nbTaxis; i++) {
      crees.push(await creerTaxi(c, PREFIXE_DIRECT, i, lignes[i % lignes.length].id, false));
    }
    for (let j = 0; j < o.clients; j++) {
      clientsIds.push(await creerCompte(c, PREFIXE_DIRECT, nbTaxis + j, 'CLIENT'));
    }
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }

  const horloge = new Horloge(o.acceleration, lireHeure(o.heure));
  const ctx: Contexte = {
    api,
    horloge,
    rng: generateur(o.graine),
    options: o,
    lignes,
    stats: statistiquesVides(),
    presences: new Map(),
    journal: (m) => console.log(`[${hhmm(horloge.minutesDuJour())}] ${m}`),
  };

  // Démarrage en régime établi (4D-2) : une flotte qui part toute de la station au même
  // instant roule ensuite par vagues, et les places libres n'apparaissent qu'à certains moments.
  // Chaque taxi commence donc à un point tiré au hasard de sa ligne, avec 3 à 6 places occupées
  // (hypothèse de simulation) ; les attentes à la station suivent ensuite le modèle.
  const taxis = crees.map((t, i) => {
    const ligne = lignes[i % lignes.length];
    return new TaxiSimule(
      i,
      new Identite(t.utilisateurId, 'CHAUFFEUR', jwt, dureeS),
      t.vehiculeId,
      ligne,
      ctx,
      { places: 3 + Math.floor(ctx.rng() * 4), abscisse: ctx.rng() * (ligne.longueurM - 200) },
    );
  });
  const clients = clientsIds.map(
    (id, j) => new ClientSimule(j, new Identite(id, 'CLIENT', jwt, dureeS), ctx),
  );
  for (const t of taxis) await t.demarrer();
  await Promise.all(clients.map((x) => x.connecter()));
  for (const t of taxis) t.lancer();
  ctx.journal(
    `${taxis.length} taxis sur ${lignes.length} lignes, ${clients.length} clients, ` +
      `×${o.acceleration}, ${o.dureeMin} min réelles (Ctrl+C pour arrêter plus tôt)`,
  );

  let arret = false;
  process.once('SIGINT', () => {
    ctx.journal('Arrêt demandé, fin des services en cours…');
    arret = true;
  });

  // EF-47 : demandes de Poisson par ligne, au taux de l'heure simulée (pointes HR-7).
  const finReelle = Date.now() + o.dureeMin * 60_000;
  // Heure légale = GMT (décret n° 2.26.530) : jour de la semaine en UTC, comme estFerie, quel
  // que soit le fuseau réglé sur le poste.
  const aujourdhui = new Date();
  const jourSemaine = aujourdhui.getUTCDay();
  const ferie = estFerie(aujourdhui);
  let precedent = horloge.ecouleesS();
  let prochainBilan = Date.now() + 60_000;
  const demandes: Promise<void>[] = [];
  while (!arret && Date.now() < finReelle) {
    await pause(1000);
    const maintenant = horloge.ecouleesS();
    const dt = maintenant - precedent;
    precedent = maintenant;
    const taux = demandesParHeure(horloge.minutesDuJour(), jourSemaine, ferie);
    for (const ligne of lignes) {
      const n = poisson((taux * dt) / 3600, ctx.rng);
      for (let k = 0; k < n; k++) {
        const libres = clients.filter((x) => x.libre);
        if (libres.length === 0) break;
        demandes.push(libres[Math.floor(ctx.rng() * libres.length)].demander(ligne));
      }
    }
    if (Date.now() >= prochainBilan) {
      prochainBilan += 60_000;
      const s = ctx.stats;
      ctx.journal(
        `${s.demandes} demandes, ${s.sansTaxi} sans taxi, ` +
          `${Object.entries(s.etats)
            .map(([e, n]) => `${e} ${n}`)
            .join(', ')}`,
      );
    }
  }

  await Promise.all(demandes);
  await Promise.all(clients.map((x) => x.terminer()));
  await Promise.all(taxis.map((t) => t.terminer()));
  await pause(1500);
  clients.forEach((x) => x.fermer());

  const s = ctx.stats;
  console.log('\nBilan de la simulation');
  console.log(`  durée simulée : ${Math.round(horloge.ecouleesS() / 60)} min (×${o.acceleration})`);
  console.log(
    `  positions envoyées : ${s.positions} (ignorées par le serveur : ${s.positionsIgnorees})`,
  );
  console.log(`  passagers hors app : ${s.montees} montées, ${s.descentes} descentes`);
  console.log(`  demandes : ${s.demandes}, sans taxi disponible : ${s.sansTaxi}`);
  const taux = s.pointe.demandes ? Math.round((100 * s.pointe.sansTaxi) / s.pointe.demandes) : 0;
  console.log(
    `  en heure de pointe : ${s.pointe.sansTaxi} sans taxi sur ${s.pointe.demandes} demandes (${taux} %)`,
  );
  console.log(`  réservations refusées à la création (409/400) : ${s.creationsRefusees}`);
  console.log(`  ETA des taxis choisis : osrm ${s.etaSource.osrm}, trace ${s.etaSource.trace}`);
  for (const [etat, n] of Object.entries(s.etats).sort()) console.log(`  ${etat} : ${n}`);
}

async function main(): Promise<void> {
  const o = lireOptions(process.argv.slice(2));
  const p = pool();
  try {
    if (o.mode === 'nettoyer') {
      const n = await nettoyer(p, PREFIXE_SIMULATEUR);
      console.log(`Données du simulateur supprimées : ${n} comptes.`);
    } else if (o.mode === 'historique') {
      await genererHistorique(p, o);
    } else if (o.mode === 'demo') {
      process.exitCode = await demo(p, o);
    } else {
      await direct(p, o);
    }
  } finally {
    await p.end();
  }
}

main()
  .then(() => process.exit())
  .catch((err: Error) => {
    console.error(`Erreur : ${err.message}`);
    process.exit(1);
  });
