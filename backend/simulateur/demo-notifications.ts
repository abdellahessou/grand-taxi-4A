import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import type { Socket } from 'socket.io-client';
import { normaliserTelephone } from '../src/commun/telephone';
import { Api, attendreConnexion, pause } from './api';
import { CandidatApi } from './client';
import {
  chargerLignes,
  creerCompte,
  creerTaxi,
  Identite,
  LigneSimulee,
  nettoyer,
  pool,
  signeur,
} from './comptes';
import { Contexte, Horloge, statistiquesVides } from './contexte';
import { Coord, pointA } from './geometrie';
import { centile, generateur, lireHeure } from './modele';
import { ABSCISSE_CLIENT_DEMO_M, DEFAUTS, lireDistanceDemo } from './options';
import { ETATS_TERMINAUX, ReservationApi, TaxiSimule } from './taxi';

/*
 * Partie 5E (D7 a, D8 a) : démonstration des notifications push sur un seul émulateur, avec les
 * deux apps installées et les comptes de démo (npm run creer:comptes-demo). L'autre partie de
 * la course est jouée par le simulateur.
 *
 *   npm run demo:notifications -- --scenario client [--distance-m 400]   app client en arrière-plan
 *   npm run demo:notifications -- --scenario chauffeur   app chauffeur en arrière-plan
 *   npm run mesure:enf07 [-- --n 20]                     ENF-07, 95e centile corrigé
 *
 * Lancés par scripts/demo/lancer-demo.ps1 et scripts/demo/mesurer-enf07.ps1, qui trouvent adb
 * (variable ADB) et l'émulateur (variable APPAREIL, emulator-5554 par défaut).
 */

/** Comptes de ce mode, sous le préfixe du simulateur : --nettoyer les supprime aussi. */
const PREFIXE_PUSH = '+212699912';
const LIGNE_DEMO = 'Agdal → Hay Riad';

const adb = process.env.ADB ?? 'adb';
const appareil = process.env.APPAREIL ?? 'emulator-5554';
const t0 = Date.now();
const log = (m: string) =>
  console.log(`[+${((Date.now() - t0) / 1000).toFixed(1).padStart(5)} s] ${m}`);

function adbSortie(...args: string[]): string {
  return execFileSync(adb, ['-s', appareil, ...args], { encoding: 'utf8' });
}

/** Bouton Accueil de l'émulateur : l'app au premier plan passe en arrière-plan. */
function arrierePlan(): void {
  adbSortie('shell', 'input', 'keyevent', 'KEYCODE_HOME');
  log('Émulateur : bouton Accueil, l’app passe en arrière-plan');
}

/** GPS de l'émulateur (même commande que scripts/emulateur/position-client.ps1). */
function gps(p: Coord): void {
  adbSortie('emu', 'geo', 'fix', String(p.lon), String(p.lat));
}

async function idDemo(p: Pool, role: 'CLIENT' | 'CHAUFFEUR'): Promise<string> {
  const brut = process.env[`DEMO_${role}_TELEPHONE`] ?? '';
  const tel = normaliserTelephone(brut);
  if (!tel) throw new Error(`DEMO_${role}_TELEPHONE absent ou invalide dans .env`);
  const r = await p.query<{ id: string; appareils: number }>(
    `SELECT u.id, (SELECT count(*)::int FROM appareil_notification a WHERE a.utilisateur_id = u.id)
       AS appareils
       FROM utilisateur u WHERE u.telephone = $1`,
    [tel],
  );
  if (r.rows.length === 0)
    throw new Error(`Compte DEMO_${role} absent : npm run creer:comptes-demo`);
  if (r.rows[0].appareils === 0) {
    throw new Error(
      `Aucun jeton FCM pour le compte DEMO_${role} : se connecter dans l'app sur l'émulateur ` +
        '(APK construit avec google-services.json, voir mobile/README.md)',
    );
  }
  return r.rows[0].id;
}

/** Taxi simulé qui accepte toutes les demandes (3 à 8 s de réaction, comme en démo 4D). */
async function taxiSimule(
  p: Pool,
  api: Api,
  ligne: LigneSimulee,
  lignes: LigneSimulee[],
  depart = { places: 2, abscisse: 0, jusquaDemande: false },
) {
  const { jwt, dureeS } = signeur();
  const c = await p.connect();
  let cree;
  try {
    await c.query('BEGIN');
    cree = await creerTaxi(c, PREFIXE_PUSH, 0, ligne.id, false);
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
  const ctx: Contexte = {
    api,
    horloge: new Horloge(1, lireHeure('08:00')),
    rng: generateur(42),
    options: { ...DEFAUTS, mode: 'demo', acceptation: 1 },
    lignes,
    stats: statistiquesVides(),
    presences: new Map(),
    journal: log,
    bordDeRoute: [],
    arrete: false,
  };
  const taxi = new TaxiSimule(
    0,
    new Identite(cree.utilisateurId, 'CHAUFFEUR', jwt, dureeS),
    cree.vehiculeId,
    ligne,
    ctx,
    depart,
  );
  await taxi.demarrer();
  taxi.lancer();
  return taxi;
}

/**
 * Scénario 1 : le client (humain, app client) réserve le taxi simulé ; dès que la demande
 * arrive, l'app passe en arrière-plan ; le taxi accepte, puis fait la course : « Demande
 * acceptée », « Taxi en approche »… arrivent en notifications. Un appui rouvre le suivi.
 * Le taxi attend la demande à distanceM du client, puis roule : le temps passé à chercher et à
 * réserver ne change pas la durée de l'approche (400 m : 48 s à 30 km/h, 1 min 12 à 20 km/h).
 */
async function scenarioClient(
  p: Pool,
  api: Api,
  ligne: LigneSimulee,
  lignes: LigneSimulee[],
  distanceM: number,
) {
  await idDemo(p, 'CLIENT');
  const attente = pointA(ligne.trace, ligne.cumul, ABSCISSE_CLIENT_DEMO_M);
  gps(attente);
  log(`GPS de l'émulateur placé sur « ${ligne.nom} », à 2,5 km de la station`);
  const taxi = await taxiSimule(p, api, ligne, lignes, {
    places: 2,
    abscisse: ABSCISSE_CLIENT_DEMO_M - distanceM,
    jusquaDemande: true,
  });
  log(`Taxi simulé arrêté à ${distanceM} m du client, il part à la première demande.`);
  log('Dans l’app client : chercher un taxi vers Hay Riad, puis réserver.');
  let id: string | null = null;
  const limite = Date.now() + 10 * 60_000;
  while (!id && Date.now() < limite) {
    await pause(500);
    const r = await p.query<{ id: string }>(
      `SELECT id FROM reservation WHERE service_id = $1 AND etat = 'DEMANDEE'`,
      [taxi.serviceId],
    );
    id = r.rows[0]?.id ?? null;
  }
  if (!id) throw new Error('Aucune réservation reçue en 10 min');
  arrierePlan();
  log('Attendre les notifications ; un appui sur l’une d’elles rouvre le suivi.');
  let etat = 'DEMANDEE';
  while (!ETATS_TERMINAUX.includes(etat) && Date.now() < limite + 15 * 60_000) {
    await pause(1000);
    const r = await p.query<{ etat: string }>('SELECT etat FROM reservation WHERE id = $1', [id]);
    if (r.rows[0].etat !== etat) log(`Réservation → ${(etat = r.rows[0].etat)}`);
  }
  // La course est supprimée à la fin du script : laisser le temps de montrer le prix et de noter.
  if (etat === 'TERMINEE') {
    log('Noter le chauffeur dans l’app : le script attend la note, 60 s au plus.');
    const finNote = Date.now() + 60_000;
    let notee = false;
    while (!notee && Date.now() < finNote) {
      await pause(1000);
      const r = await p.query('SELECT 1 FROM evaluation WHERE reservation_id = $1', [id]);
      notee = r.rows.length > 0;
    }
    log(notee ? 'Note reçue.' : 'Pas de note reçue.');
    if (notee) await pause(5000);
  }
  await taxi.terminer();
}

/**
 * Scénario 2 : le chauffeur de démo a ouvert son service dans l'app chauffeur ; l'app passe en
 * arrière-plan, puis un client simulé le trouve par la recherche et le réserve : la
 * notification « Nouvelle demande » arrive avec le son du canal « Demandes ». Le chauffeur
 * touche la notification et accepte ou refuse dans l'app ; sans réponse, la demande expire.
 */
async function scenarioChauffeur(p: Pool, api: Api, lignes: LigneSimulee[]) {
  const chauffeurId = await idDemo(p, 'CHAUFFEUR');
  const s = await p.query<{ id: string; ligne_id: string }>(
    `SELECT s.id, s.ligne_id FROM service_taxi s JOIN chauffeur c ON c.id = s.chauffeur_id
      WHERE c.utilisateur_id = $1 AND s.fin IS NULL`,
    [chauffeurId],
  );
  if (s.rows.length === 0) {
    throw new Error(
      'Pas de service ouvert : dans l’app chauffeur, déclarer la ligne et sortir de la station ' +
        '(scripts/emulateur/trajet-chauffeur.ps1 fait rouler le GPS)',
    );
  }
  const { id: serviceId, ligne_id } = s.rows[0];
  const ligne = lignes.find((l) => l.id === ligne_id);
  if (!ligne) throw new Error('Ligne du service introuvable');
  arrierePlan();
  const { jwt, dureeS } = signeur();
  const c = await p.connect();
  let clientId: string;
  try {
    clientId = await creerCompte(c, PREFIXE_PUSH, 1, 'CLIENT');
  } finally {
    c.release();
  }
  const client = new Identite(clientId, 'CLIENT', jwt, dureeS);
  // Le client simulé cherche le taxi de démo le long de sa ligne, comme le ferait l'app.
  for (let m = 300; m + 1500 < ligne.longueurM; m += 250) {
    const position = pointA(ligne.trace, ligne.cumul, m);
    const destination = pointA(ligne.trace, ligne.cumul, m + 1500);
    const rech = await api.appel<{ candidats: CandidatApi[] }>('POST', '/recherches', client, {
      position,
      destination,
      nbPlaces: 1,
    });
    if (!rech.corps.candidats?.some((x) => x.serviceId === serviceId)) continue;
    const r = await api.appel<ReservationApi>('POST', '/reservations', client, {
      serviceId,
      nbPlaces: 1,
      priseEnCharge: position,
      depose: destination,
      cleIdempotence: randomUUID(),
    });
    if (r.statut !== 201) throw new Error(`POST /reservations → ${r.statut}`);
    log(`Demande envoyée (à ${m} m du départ de la ligne) : la notification doit sonner.`);
    const s2 = api.socket(client);
    await attendreConnexion(s2);
    const fin = await new Promise<string>((ok) => {
      const t = setTimeout(() => ok('sans réponse'), 3 * 60_000);
      s2.on('reservation', (x: ReservationApi) => {
        log(`Réservation → ${x.etat}`);
        if (x.etat !== 'DEMANDEE') {
          clearTimeout(t);
          ok(x.etat);
        }
      });
    });
    s2.close();
    log(`Fin du scénario chauffeur (${fin}). La course continue dans l’app si elle est acceptée.`);
    return;
  }
  throw new Error(
    'Le taxi de démo n’apparaît pas dans la recherche : est-il sorti de la station ?',
  );
}

/**
 * Écart d'horloge émulateur − PC (exigence 6 de 5E). Cinq allers-retours « adb shell date » ;
 * on garde le plus court, et on suppose la lecture faite à mi-chemin. Incertitude : la moitié
 * de l'aller-retour.
 */
function ecartHorloge(): { ecartMs: number; incertitudeMs: number } {
  let meilleur = { ecartMs: 0, incertitudeMs: Infinity };
  for (let i = 0; i < 5; i++) {
    const avant = Date.now();
    const brut = adbSortie('shell', 'date', '+%s%N').trim();
    const apres = Date.now();
    if (!/^\d{16,}$/.test(brut)) {
      throw new Error(`« date +%s%N » non pris en charge sur l'émulateur : ${brut}`);
    }
    const appareilMs = Number(BigInt(brut) / 1_000_000n);
    const demi = (apres - avant) / 2;
    if (demi < meilleur.incertitudeMs) {
      meilleur = { ecartMs: appareilMs - (avant + demi), incertitudeMs: demi };
    }
  }
  return meilleur;
}

/**
 * ENF-07 (D8 a) : délai entre l'acceptation par le chauffeur et la réception de la
 * notification « Demande acceptée » par l'app client de l'émulateur (cible : < 10 s pour 95 %).
 * Départ : réception de l'événement ACCEPTEE par le WebSocket du script (horloge du PC), juste
 * après la validation en base, au moment où l'API appelle FCM. Arrivée : heure de réception
 * écrite par l'app dans logcat (horloge de l'émulateur), corrigée de l'écart d'horloge.
 * Les réservations sont faites au nom du compte client de démo, puis annulées ; elles sont
 * supprimées à la fin avec le taxi simulé.
 */
async function mesurerEnf07(
  p: Pool,
  api: Api,
  ligne: LigneSimulee,
  lignes: LigneSimulee[],
  n: number,
) {
  const clientId = await idDemo(p, 'CLIENT');
  const { jwt, dureeS } = signeur();
  const client = new Identite(clientId, 'CLIENT', jwt, dureeS);
  const ecartDebut = ecartHorloge();
  log(
    `Écart d'horloge émulateur − PC : ${ecartDebut.ecartMs} ms (± ${ecartDebut.incertitudeMs} ms)`,
  );
  adbSortie('logcat', '-c');
  arrierePlan();
  const taxi = await taxiSimule(p, api, ligne, lignes);
  const sock: Socket = api.socket(client);
  await attendreConnexion(sock);
  const acceptees = new Map<string, number>();
  let attendue: ((id: string) => void) | null = null;
  sock.on('reservation', (x: ReservationApi) => {
    if (x.etat === 'ACCEPTEE' && !acceptees.has(x.id)) {
      acceptees.set(x.id, Date.now());
      attendue?.(x.id);
    }
  });
  while (taxi.abscisseCourante < 300) await pause(200);
  for (let i = 0; i < n; i++) {
    const a = taxi.abscisseCourante + 700;
    if (a + 1100 > ligne.longueurM) {
      log('Fin de ligne atteinte : mesure arrêtée plus tôt');
      break;
    }
    const r = await api.appel<ReservationApi>('POST', '/reservations', client, {
      serviceId: taxi.serviceId,
      nbPlaces: 1,
      priseEnCharge: pointA(ligne.trace, ligne.cumul, a),
      depose: pointA(ligne.trace, ligne.cumul, a + 1000),
      cleIdempotence: randomUUID(),
    });
    if (r.statut !== 201) {
      log(`POST /reservations → ${r.statut} ${JSON.stringify(r.corps)}`);
      break;
    }
    const id = r.corps.id;
    const ok = await new Promise<boolean>((fin) => {
      if (acceptees.has(id)) return fin(true);
      const t = setTimeout(() => fin(false), 30_000);
      attendue = (x) => {
        if (x === id) {
          clearTimeout(t);
          fin(true);
        }
      };
    });
    log(`${i + 1}/${n} : ${ok ? 'acceptée' : 'pas acceptée en 30 s'}`);
    // Le temps que FCM livre la notification avant l'annulation (qui ne notifie que le chauffeur).
    await pause(3000);
    await api.appel('POST', `/reservations/${id}/annuler`, client);
  }
  sock.close();
  await taxi.terminer();
  await pause(5000);
  const ecartFin = ecartHorloge();
  const ecart = (ecartDebut.ecartMs + ecartFin.ecartMs) / 2;
  const journal = adbSortie('logcat', '-d', '-s', 'flutter');
  const recues = new Map<string, number>();
  for (const m of journal.matchAll(/ENF07 reservationId=(\S+) etat=ACCEPTEE recu=(\d+)/g)) {
    if (!recues.has(m[1])) recues.set(m[1], Number(m[2]));
  }
  const delais: number[] = [];
  for (const [id, depart] of acceptees) {
    const recu = recues.get(id);
    if (recu !== undefined) delais.push(recu - ecart - depart);
  }
  const p95 = centile(delais, 95);
  console.log('');
  console.log(`ENF-07 : ${delais.length} notifications reçues sur ${acceptees.size} acceptations`);
  console.log(
    `Écart d'horloge : début ${ecartDebut.ecartMs} ms, fin ${ecartFin.ecartMs} ms, ` +
      `moyenne retenue ${Math.round(ecart)} ms (incertitude ± ${Math.max(ecartDebut.incertitudeMs, ecartFin.incertitudeMs)} ms)`,
  );
  if (p95 !== null) {
    const med = centile(delais, 50) ?? 0;
    console.log(
      `Délai : médiane ${(med / 1000).toFixed(2)} s, p95 ${(p95 / 1000).toFixed(2)} s, ` +
        `max ${(Math.max(...delais) / 1000).toFixed(2)} s (cible : p95 < 10 s)`,
    );
  }
  const perdues = acceptees.size - delais.length;
  if (perdues > 0) console.log(`${perdues} notification(s) non reçue(s) : comptées comme échecs.`);
  return p95 !== null && p95 < 10_000 && perdues === 0 ? 0 : 1;
}

async function principal(): Promise<number> {
  const args = process.argv.slice(2);
  const val = (cle: string) => {
    const i = args.indexOf(`--${cle}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const p = pool();
  try {
    await nettoyer(p, PREFIXE_PUSH);
    const lignes = await chargerLignes(p);
    const ligne = lignes.find((l) => l.nom === LIGNE_DEMO);
    if (!ligne) throw new Error(`Ligne « ${LIGNE_DEMO} » absente : npm run importer:geojson`);
    const api = new Api(process.env.API_URL ?? 'http://localhost:3000');
    if (args.includes('--enf07')) {
      const n = Number(val('n') ?? 20);
      if (!Number.isInteger(n) || n < 1 || n > 100) throw new Error('--n attend 1 à 100');
      return await mesurerEnf07(p, api, ligne, lignes, n);
    }
    const scenario = val('scenario');
    if (scenario === 'client') {
      await scenarioClient(p, api, ligne, lignes, lireDistanceDemo(val('distance-m')));
    } else if (scenario === 'chauffeur') await scenarioChauffeur(p, api, lignes);
    else throw new Error('--scenario client|chauffeur, ou --enf07');
    return 0;
  } finally {
    // Le client simulé du scénario chauffeur reste tant que sa course n'est pas finie.
    if (process.argv.includes('--scenario') && val('scenario') === 'chauffeur') {
      log('Client simulé gardé (course en cours) : npm run simulateur -- --nettoyer le supprime.');
    } else {
      await nettoyer(p, PREFIXE_PUSH);
    }
    await p.end();
  }
}

principal()
  .then((code) => process.exit(code))
  .catch((err: Error) => {
    console.error(`Erreur : ${err.message}`);
    process.exit(1);
  });
