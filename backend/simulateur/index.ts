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
import { Contexte, Horloge, ResultatDemande, statistiquesVides } from './contexte';
import { demo } from './demo';
import { genererHistorique } from './historique';
import { writeFileSync } from 'node:fs';
import {
  ABANDON_S,
  estFerie,
  generateur,
  lireHeure,
  planifierDemandes,
  porteAPorteS,
  resumer,
  tirerHorsCorridor,
} from './modele';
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
    bordDeRoute: [],
    arrete: false,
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
    `${taxis.length} taxis sur ${lignes.length} lignes, ${clients.length} clients (${o.client}), ` +
      `×${o.acceleration}, ${o.dureeMin} min réelles (Ctrl+C pour arrêter plus tôt)`,
  );

  let arret = false;
  process.once('SIGINT', () => {
    ctx.journal('Arrêt demandé, fin des services en cours…');
    arret = true;
  });

  // EF-47 / 6-0 (D2) : demandes de Poisson par ligne, au taux de l'heure simulée (pointes
  // HR-7), planifiées d'avance avec leur propre générateur (graine + 1) : deux simulations
  // jumelles, --mode app et --mode signe, jouent exactement les mêmes demandes.
  const finReelle = Date.now() + o.dureeMin * 60_000;
  const dureeSimS = o.dureeMin * 60 * o.acceleration;
  // Heure légale = GMT (décret n° 2.26.530) : jour de la semaine en UTC, comme estFerie, quel
  // que soit le fuseau réglé sur le poste.
  // --date rejoue un jour donné (6-0 : mesure du vendredi 18/12/2026, avec pointes).
  const aujourdhui = o.date ? new Date(`${o.date}T12:00:00Z`) : new Date();
  console.log(
    `  jour simulé : ${aujourdhui.toISOString().slice(0, 10)} (jour ${aujourdhui.getUTCDay()}, férié : ${estFerie(aujourdhui) ? 'oui' : 'non'})`,
  );
  const plan = planifierDemandes(
    lireHeure(o.heure),
    dureeSimS,
    lignes.length,
    aujourdhui.getUTCDay(),
    estFerie(aujourdhui),
    o.absence,
    generateur(o.graine + 1),
  );
  // 6-C (HR-23) : destinations hors corridor, tirées à part (graine + 2).
  tirerHorsCorridor(plan, o.horsCorridor, generateur(o.graine + 2));
  // 6-C (RM-16) : une déviation toutes les 3600 / n s simulées, confiée à un taxi tiré au
  // hasard (graine + 3) qui la joue dès qu'il le peut (TaxiSimule.peutDevier).
  const rngDeviation = generateur(o.graine + 3);
  const periodeDeviationS = o.deviation > 0 ? 3600 / o.deviation : Infinity;
  let prochaineDeviationS = periodeDeviationS / 2;
  let suivante = 0;
  let prochainBilan = Date.now() + 60_000;
  const demandes: Promise<void>[] = [];
  while (!arret && Date.now() < finReelle) {
    await pause(250);
    const maintenant = horloge.ecouleesS();
    while (maintenant >= prochaineDeviationS) {
      prochaineDeviationS += periodeDeviationS;
      const libres = taxis.filter((t) => !t.deviationDemandee);
      if (libres.length > 0) {
        libres[Math.floor(rngDeviation() * libres.length)].deviationDemandee = true;
        ctx.stats.deviation.demandees++;
      }
    }
    while (suivante < plan.length && plan[suivante].tS <= maintenant) {
      const d = plan[suivante++];
      // Premier client libre (pas de tirage : le générateur des taxis n'est pas touché).
      const libre = clients.find((x) => x.libre);
      if (!libre) {
        ctx.stats.perdues++;
        continue;
      }
      demandes.push(libre.demander(lignes[d.ligne], d));
    }
    if (Date.now() >= prochainBilan) {
      prochainBilan += 60_000;
      const s = ctx.stats;
      const servis = s.resultats.filter((r) => r.issue === 'servi').length;
      ctx.journal(
        `${s.demandes} demandes, ${servis} clients montés, ${ctx.bordDeRoute.length} au bord de la route`,
      );
    }
  }

  // Fin : plus de relance, annulation des demandes en cours, puis fin des services.
  ctx.arrete = true;
  await Promise.all(clients.map((x) => x.terminer()));
  await Promise.all(taxis.map((t) => t.terminer()));
  await Promise.race([Promise.all(demandes), pause(10_000)]);
  await pause(1500);
  clients.forEach((x) => x.fermer());

  const s = ctx.stats;
  console.log('\nBilan de la simulation');
  console.log(`  durée simulée : ${Math.round(horloge.ecouleesS() / 60)} min (×${o.acceleration})`);
  console.log(
    `  positions envoyées : ${s.positions} (ignorées par le serveur : ${s.positionsIgnorees})`,
  );
  console.log(`  passagers hors app : ${s.montees} montées, ${s.descentes} descentes`);
  console.log(`  demandes : ${s.demandes} (sans client libre : ${s.perdues})`);
  if (o.client === 'app') {
    const taux = s.pointe.demandes ? Math.round((100 * s.pointe.sansTaxi) / s.pointe.demandes) : 0;
    console.log(
      `  première recherche sans taxi : ${s.sansTaxi} ; en pointe ${s.pointe.sansTaxi} sur ${s.pointe.demandes} (${taux} %)`,
    );
    console.log(`  recherches relancées : ${s.relances}`);
    console.log(`  réservations refusées à la création (409/400) : ${s.creationsRefusees}`);
    console.log(`  ETA des taxis choisis : osrm ${s.etaSource.osrm}, trace ${s.etaSource.trace}`);
    for (const [etat, n] of Object.entries(s.etats).sort()) console.log(`  ${etat} : ${n}`);
  }

  // 6-0 : mesure sur les demandes faites au moins 30 min avant la fin, pour qu'aucune ne soit
  // coupée par la fin de la simulation avant un abandon possible.
  const mesure = s.resultats.filter((r) => r.tS <= dureeSimS - ABANDON_S);
  const bilan = {
    mode: o.client,
    graine: o.graine,
    taxis: taxis.length,
    clients: clients.length,
    placesGardees: o.placesGardees,
    acceleration: o.acceleration,
    heure: o.heure,
    dureeSimMin: Math.round(dureeSimS / 60),
    demandesPlanifiees: plan.length,
    perdues: s.perdues,
    toutes: bilanFenetre(mesure),
    pointe: bilanFenetre(mesure.filter((r) => r.pointe)),
    horsPointe: bilanFenetre(mesure.filter((r) => !r.pointe)),
    classementServeur: process.env.CLASSEMENT ?? 'v2',
    poidsServeur: process.env.POIDS_CLASSEMENT ?? null,
    horsCorridor: o.horsCorridor,
    choix: o.choix,
    sixC: bilan6c(mesure, s),
  };
  console.log(`\nMesure 6-0 (${o.client}), demandes faites avant les 30 dernières minutes :`);
  for (const [nom, b] of [
    ['toutes', bilan.toutes],
    ['pointe', bilan.pointe],
    ['hors pointe', bilan.horsPointe],
  ] as const) {
    console.log(
      `  ${nom} : ${b.demandes} demandes, ${b.servis} servis, ${b.abandons} abandons (${b.tauxAbandon} %), ` +
        `${b.absents} absents ; attente moyenne ${b.attente.moyenneMin} min, médiane ${b.attente.medianeMin}, ` +
        `p90 ${b.attente.p90Min} (abandons comptés à 30 min : moyenne ${b.attenteAvecAbandons.moyenneMin}, médiane ${b.attenteAvecAbandons.medianeMin})` +
        (o.client === 'signe'
          ? ` ; taxis pleins vus : moyenne ${b.pleinsVusMoyenne}`
          : ` ; écart à l'ETA : médiane ${b.ecartEta.medianeMin} min, p90 ${b.ecartEta.p90Min}`),
    );
    const d = b.decomposition;
    if (d) {
      console.log(
        `    décomposition (servis, moyennes) : recherche ${d.rechercheMin} min, ` +
          `réservations échouées ${d.echecsMin} min, acceptation ${d.acceptationMin} min, ` +
          `approche ${d.approcheMin} min ; ${d.servisAvecEchec} servis sur ${b.servis} après au moins un échec ; ` +
          `${d.recherchesMoyennes} recherches par demande (${d.recherchesVidesMoyennes} vides) ; ` +
          `échecs : ${d.refusees} refusées, ${d.expirees} expirées, ${d.annulees} annulées, ` +
          `${d.creationsRefusees} refusées à la création`,
      );
    }
  }
  const b6 = bilan.sixC;
  console.log(
    `\nMesure 6-C (classement ${bilan.classementServeur}${bilan.poidsServeur ? `, poids ${bilan.poidsServeur}` : ''}, ` +
      `hors corridor ${Math.round(o.horsCorridor * 100)} %, choix ${o.choix}) :`,
  );
  console.log(
    `  porte-à-porte des servis arrivés : ${b6.porteAPorte.n} clients, moyenne ${b6.porteAPorte.moyenneMin} min, ` +
      `médiane ${b6.porteAPorte.medianeMin}, p90 ${b6.porteAPorte.p90Min}`,
  );
  console.log(
    `  servis par un trajet croisé : ${b6.partCroises} % ; par une autre ligne : ${b6.partAutreLigne} % ; ` +
      `marche moyenne ${b6.marcheMoyenneM} m ; premier taxi différent de V1 : ${b6.partPremierDifferentDeV1} % ` +
      `de ${s.classement.recherches} recherches (${s.classement.plusieurs} avec au moins deux taxis, ` +
      `${s.classement.plusieursLignes} avec au moins deux lignes)`,
  );
  const dv = s.deviation;
  console.log(
    `  déviations : ${dv.demandees} demandées, ${dv.jouees} jouées, ${dv.delaisDetectionS.length} détectées ` +
      `(délai ${b6.detection.min}–${b6.detection.max} s, médiane ${b6.detection.mediane} s), ${dv.nonDetectees} non détectées ; ` +
      `positions hors tracé hors déviation : ${dv.positionsHorsTrace} ; fausses alertes : ${dv.faussesAlertes}`,
  );
  if (o.sortie) {
    writeFileSync(o.sortie, JSON.stringify({ ...bilan, resultats: s.resultats }, null, 2));
    console.log(`  bilan écrit dans ${o.sortie}`);
  }
}

/** 6-C : métriques de la comparaison V1 / V2 et des déviations. */
function bilan6c(r: ResultatDemande[], s: ReturnType<typeof statistiquesVides>) {
  const servis = r.filter((x) => x.issue === 'servi');
  const pap = servis.map(porteAPorteS).filter((x): x is number => x !== null);
  const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : 0);
  const marches = servis.map((x) => (x.marcheDepartM ?? 0) + (x.marcheArriveeM ?? 0));
  const det = [...s.deviation.delaisDetectionS].sort((a, b) => a - b);
  const arrondi = (x: number | undefined) => (x === undefined ? null : Math.round(x * 10) / 10);
  return {
    porteAPorte: resumer(pap),
    servisHorsCorridor: servis.filter((x) => x.horsCorridor).length,
    partCroises: pct(servis.filter((x) => x.croise).length, servis.length),
    partAutreLigne: pct(servis.filter((x) => x.autreLigne).length, servis.length),
    marcheMoyenneM: marches.length
      ? Math.round(marches.reduce((a, b) => a + b, 0) / marches.length)
      : null,
    partPremierDifferentDeV1: pct(s.classement.premierDifferentDeV1, s.classement.recherches),
    classement: s.classement,
    deviation: s.deviation,
    detection: {
      min: arrondi(det[0]),
      mediane: arrondi(det[Math.floor((det.length - 1) / 2)]),
      max: arrondi(det[det.length - 1]),
    },
  };
}

/** 6-0 : résumé d'un ensemble de demandes (mode app ou signe). */
function bilanFenetre(r: ResultatDemande[]) {
  const presents = r.filter((x) => x.issue !== 'absent' && x.issue !== 'interrompu');
  const servis = r.filter((x) => x.issue === 'servi');
  const abandons = r.filter((x) => x.issue === 'abandon').length;
  const vus = r.filter((x) => x.pleinsVus !== undefined).map((x) => x.pleinsVus!);
  return {
    demandes: r.length,
    servis: servis.length,
    abandons,
    absents: r.filter((x) => x.issue === 'absent').length,
    interrompues: r.filter((x) => x.issue === 'interrompu').length,
    tauxAbandon: presents.length ? Math.round((100 * abandons) / presents.length) : 0,
    attente: resumer(servis.map((x) => x.attenteS!)),
    // Calibrage : un abandon compte pour 30 min (borne basse de l'attente qu'il aurait eue).
    attenteAvecAbandons: resumer([
      ...servis.map((x) => x.attenteS!),
      ...Array<number>(abandons).fill(ABANDON_S),
    ]),
    pleinsVusMoyenne: vus.length
      ? Math.round((vus.reduce((a, b) => a + b, 0) / vus.length) * 10) / 10
      : null,
    ecartEta: resumer(
      servis.filter((x) => x.ecartEtaS !== undefined).map((x) => Math.abs(x.ecartEtaS!)),
    ),
    decomposition: decomposer(r),
  };
}

/**
 * 6-0 : décomposition de l'attente en mode app. Les durées sont des moyennes sur les clients
 * servis (leur somme redonne l'attente moyenne) ; les compteurs portent sur tous les présents.
 */
function decomposer(r: ResultatDemande[]) {
  const avec = r.filter((x) => x.decomposition && x.issue !== 'absent' && x.issue !== 'interrompu');
  if (avec.length === 0) return null;
  const servis = avec.filter(
    (x) => x.issue === 'servi' && x.decomposition!.approcheS !== undefined,
  );
  const moyMin = (f: (x: ResultatDemande) => number, l: ResultatDemande[]) =>
    l.length ? Math.round((l.reduce((a, x) => a + f(x), 0) / l.length / 60) * 10) / 10 : null;
  const somme = (f: (x: ResultatDemande) => number) => avec.reduce((a, x) => a + f(x), 0);
  const moy = (f: (x: ResultatDemande) => number) => Math.round((somme(f) / avec.length) * 10) / 10;
  return {
    presents: avec.length,
    rechercheMin: moyMin((x) => x.decomposition!.rechercheS!, servis),
    echecsMin: moyMin((x) => x.decomposition!.tempsEchecsS, servis),
    acceptationMin: moyMin((x) => x.decomposition!.acceptationS!, servis),
    approcheMin: moyMin((x) => x.decomposition!.approcheS!, servis),
    servisAvecEchec: servis.filter(
      (x) =>
        x.decomposition!.creationsRefusees +
          x.decomposition!.echecs.REFUSEE +
          x.decomposition!.echecs.EXPIREE +
          x.decomposition!.echecs.ANNULEE >
        0,
    ).length,
    recherchesMoyennes: moy((x) => x.decomposition!.recherches),
    recherchesVidesMoyennes: moy((x) => x.decomposition!.recherchesVides),
    refusees: somme((x) => x.decomposition!.echecs.REFUSEE),
    expirees: somme((x) => x.decomposition!.echecs.EXPIREE),
    annulees: somme((x) => x.decomposition!.echecs.ANNULEE),
    creationsRefusees: somme((x) => x.decomposition!.creationsRefusees),
  };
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
