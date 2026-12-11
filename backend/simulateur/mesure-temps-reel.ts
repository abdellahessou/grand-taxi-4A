import { randomUUID } from 'node:crypto';
import net from 'node:net';
import type { Socket } from 'socket.io-client';
import { Api, attendreConnexion, pause } from './api';
import {
  chargerLignes,
  creerCompte,
  creerTaxi,
  Identite,
  LigneSimulee,
  nettoyer,
  pool,
  PREFIXE_MESURE,
  signeur,
} from './comptes';
import { pointA } from './geometrie';
import { centile } from './modele';

/*
 * D14d. Deux mesures du temps réel, l'une après l'autre :
 * - ENF-03 : délai entre l'envoi d'une position par l'app chauffeur et sa réception par le
 *   client qui suit ce taxi (cible : p95 < 3 s sur un réseau normal) ;
 * - ENF-06 : délai entre le retour du réseau après une coupure et le moment où le client est
 *   reconnecté et a retrouvé l'état de son suivi (cible : < 10 s).
 *
 *   npm run mesure:temps-reel [-- --positions 200 --taxis-fond 10 --coupures 5 --duree-coupure-s 10]
 *
 * Montage : un taxi mesuré, avec une réservation ACCEPTEE d'un client abonné, et des taxis de
 * fond qui envoient eux aussi une position toutes les 1,1 s, pour que le serveur ne traite pas
 * un seul flux. Le délai mesuré va de l'horodatage mis par l'émetteur à la réception de
 * « taxi:position » par le client : validation, PostGIS, Redis, pub/sub et socket.io compris.
 * Émetteur et client tournent sur la même machine (même horloge, pas de décalage). L'affichage
 * dans l'app Flutter n'est pas compris : il sera mesuré avec les apps (S8–S10).
 *
 * ENF-06 : le client passe par un relais TCP local (module node:net, sans dépendance) placé
 * entre lui et l'API. Couper le réseau, c'est fermer toutes les connexions du relais et refuser
 * les nouvelles pendant --duree-coupure-s secondes ; pendant ce temps, socket.io réessaie avec
 * son attente progressive (1 s, puis jusqu'à 4 s, comme le simulateur). Au retour du réseau, le
 * chronomètre court jusqu'à la reconnexion (« connect ») puis jusqu'au premier « taxi:position »
 * reçu : le serveur a rattaché le client à la salle du taxi (état retrouvé, D3d).
 * Le taxi mesuré continue d'envoyer sa position pendant les coupures : sans elle, la
 * surveillance (ENF-05) le retirerait au bout de 60 s.
 *
 * Les comptes (+21269992…) sont supprimés à la fin, même en cas d'erreur.
 */

const INTERVALLE_MS = 1100;
/** ENF-06 : reconnexion et état retrouvé moins de 10 s après le retour du réseau. */
const CIBLE_RECONNEXION_MS = 10_000;

interface OptionsMesure {
  positions: number;
  fond: number;
  coupures: number;
  dureeCoupureS: number;
}

function lire(argv: string[]): OptionsMesure {
  const r: OptionsMesure = { positions: 200, fond: 10, coupures: 5, dureeCoupureS: 10 };
  const bornes: Record<string, [keyof OptionsMesure, number, number]> = {
    '--positions': ['positions', 10, 5000],
    '--taxis-fond': ['fond', 0, 50],
    '--coupures': ['coupures', 1, 20],
    '--duree-coupure-s': ['dureeCoupureS', 1, 60],
  };
  for (let i = 0; i < argv.length; i += 2) {
    const b = bornes[argv[i]];
    const v = Number(argv[i + 1]);
    if (!b || !Number.isInteger(v) || v < b[1] || v > b[2]) {
      throw new Error(
        `Option invalide : ${argv[i]} (--positions 10–5000, --taxis-fond 0–50, ` +
          '--coupures 1–20, --duree-coupure-s 1–60)',
      );
    }
    r[b[0]] = v;
  }
  return r;
}

/** Relais TCP entre le client et l'API, que l'on peut « débrancher » (ENF-06). */
class Relais {
  coupe = false;
  private readonly connexions = new Set<net.Socket>();
  private readonly serveur: net.Server;

  constructor(private readonly cible: URL) {
    this.serveur = net.createServer((entree) => {
      if (this.coupe) {
        entree.destroy();
        return;
      }
      const sortie = net.connect(Number(this.cible.port || 80), this.cible.hostname);
      for (const [a, b] of [
        [entree, sortie],
        [sortie, entree],
      ]) {
        this.connexions.add(a);
        a.pipe(b);
        a.on('error', () => b.destroy());
        a.on('close', () => {
          this.connexions.delete(a);
          b.destroy();
        });
      }
    });
  }

  ecouter(): Promise<string> {
    return new Promise((ok) =>
      this.serveur.listen(0, '127.0.0.1', () => {
        ok(`http://127.0.0.1:${(this.serveur.address() as net.AddressInfo).port}`);
      }),
    );
  }

  couper(): void {
    this.coupe = true;
    for (const c of this.connexions) c.destroy();
  }

  retablir(): void {
    this.coupe = false;
  }

  fermer(): void {
    this.couper();
    this.serveur.close();
  }
}

/** Attend un événement socket.io, ou échoue après ms. */
function evenement(s: Socket, nom: string, ms: number): Promise<void> {
  return new Promise((ok, ko) => {
    const t = setTimeout(() => ko(new Error(`${nom} non reçu en ${ms} ms`)), ms);
    s.once(nom, () => {
      clearTimeout(t);
      ok();
    });
  });
}

/** Va-et-vient entre 200 et 700 m : hors station (RM-11), loin du client (pas d'approche). */
function abscisseVaEtVient(k: number): number {
  const x = (k * 40) % 1000;
  return 200 + (x <= 500 ? x : 1000 - x);
}

interface Emetteur {
  socket: Socket;
  ligne: LigneSimulee;
}

function emettre(e: Emetteur, k: number): void {
  const p = pointA(e.ligne.trace, e.ligne.cumul, abscisseVaEtVient(k));
  const horodatage = Date.now();
  e.socket.emit('position', { ...p, vitesse: 30, horodatage });
}

async function main(): Promise<void> {
  const { positions, fond, coupures, dureeCoupureS } = lire(process.argv.slice(2));
  const api = new Api(process.env.API_URL ?? 'http://localhost:3000');
  const p = pool();
  const sockets: Socket[] = [];
  const relais = new Relais(new URL(api.url));
  let emission: NodeJS.Timeout | undefined;
  try {
    await nettoyer(p, PREFIXE_MESURE);
    const lignes = await chargerLignes(p);
    const ligne = lignes.find((l) => l.nom === 'Agdal → Hay Riad') ?? lignes[0];
    const { jwt, dureeS } = signeur();

    // Services ouverts directement en SQL : la mesure porte sur le temps réel, pas sur EF-15.
    const c = await p.connect();
    const taxis: { uid: string; ligne: LigneSimulee; serviceId: string }[] = [];
    let clientId: string;
    try {
      await c.query('BEGIN');
      for (let i = 0; i <= fond; i++) {
        const l = i === 0 ? ligne : lignes[i % lignes.length];
        const t = await creerTaxi(c, PREFIXE_MESURE, i, l.id, true);
        taxis.push({ uid: t.utilisateurId, ligne: l, serviceId: t.serviceId! });
      }
      clientId = await creerCompte(c, PREFIXE_MESURE, fond + 1, 'CLIENT');
      await c.query('COMMIT');
    } catch (err) {
      await c.query('ROLLBACK');
      throw err;
    } finally {
      c.release();
    }

    const emetteurs: Emetteur[] = [];
    for (const t of taxis) {
      const s = api.socket(new Identite(t.uid, 'CHAUFFEUR', jwt, dureeS));
      await attendreConnexion(s);
      sockets.push(s);
      emetteurs.push({ socket: s, ligne: t.ligne });
    }
    const mesure = taxis[0];
    const chauffeur = new Identite(mesure.uid, 'CHAUFFEUR', jwt, dureeS);
    const client = new Identite(clientId, 'CLIENT', jwt, dureeS);

    // Première position (le taxi est placé à 200 m), puis réservation acceptée : le client
    // rejoint la salle de suivi du taxi (D2d).
    emettre(emetteurs[0], 0);
    await pause(INTERVALLE_MS);
    const pec = pointA(ligne.trace, ligne.cumul, Math.max(2000, 0.4 * ligne.longueurM));
    const dep = pointA(ligne.trace, ligne.cumul, 0.8 * ligne.longueurM);
    const r = await api.appel<{ id: string }>('POST', '/reservations', client, {
      serviceId: mesure.serviceId,
      nbPlaces: 1,
      priseEnCharge: pec,
      depose: dep,
      cleIdempotence: randomUUID(),
    });
    if (r.statut !== 201) throw new Error(`POST /reservations → ${r.statut}`);
    const a = await api.appel('POST', `/reservations/${r.corps.id}/accepter`, chauffeur);
    if (a.statut !== 200) throw new Error(`accepter → ${a.statut}`);

    const sClient = api.socket(client);
    sockets.push(sClient);
    const delais: number[] = [];
    let mesurer = false;
    sClient.on('taxi:position', (x: { serviceId: string; horodatage: number }) => {
      if (mesurer && x.serviceId === mesure.serviceId) delais.push(Date.now() - x.horodatage);
    });
    await attendreConnexion(sClient);
    await pause(INTERVALLE_MS);

    console.log(
      `Mesure ENF-03 : ${positions} positions du taxi mesuré, ${fond} taxis de fond, ` +
        `une position toutes les ${INTERVALLE_MS} ms par taxi (durée ≈ ${Math.round((positions * INTERVALLE_MS) / 1000)} s)`,
    );
    mesurer = true;
    for (let k = 1; k <= positions; k++) {
      emetteurs.forEach((e) => emettre(e, k));
      await pause(INTERVALLE_MS);
    }
    await pause(3000);
    mesurer = false;

    const med = centile(delais, 50);
    const p95 = centile(delais, 95);
    const max = delais.length ? Math.max(...delais) : null;
    const min = delais.length ? Math.min(...delais) : null;
    console.log(`  reçues par le client : ${delais.length} / ${positions}`);
    console.log(`  délai min ${min} ms, médiane ${med} ms, p95 ${p95} ms, max ${max} ms`);
    const ok03 = p95 !== null && p95 < 3000 && delais.length >= positions * 0.95;
    console.log(`  ENF-03 (p95 < 3000 ms) : ${ok03 ? 'respectée' : 'NON respectée'}`);

    // ENF-06 : le même client, cette fois derrière le relais.
    sClient.close();
    console.log(
      `Mesure ENF-06 : ${coupures} coupures de ${dureeCoupureS} s du réseau du client, ` +
        `cible < ${CIBLE_RECONNEXION_MS / 1000} s après le retour du réseau`,
    );
    let k = positions;
    emission = setInterval(() => emettre(emetteurs[0], ++k), INTERVALLE_MS);
    const sRelais = new Api(await relais.ecouter()).socket(client);
    sockets.push(sRelais);
    await attendreConnexion(sRelais);
    const reconnexions: number[] = [];
    let ok06 = true;
    for (let i = 1; i <= coupures; i++) {
      await evenement(sRelais, 'taxi:position', 5000);
      const coupure = evenement(sRelais, 'disconnect', 5000);
      relais.couper();
      await coupure;
      await pause(dureeCoupureS * 1000);
      // Les deux attentes sont armées avant le retour du réseau pour ne rien manquer.
      const connecte = evenement(sRelais, 'connect', 30_000);
      const retour = Date.now();
      relais.retablir();
      try {
        await connecte;
        const tConnexion = Date.now() - retour;
        await evenement(sRelais, 'taxi:position', 30_000);
        const tEtat = Date.now() - retour;
        reconnexions.push(tEtat);
        if (tEtat >= CIBLE_RECONNEXION_MS) ok06 = false;
        console.log(
          `  coupure ${i} : reconnecté en ${tConnexion} ms, état retrouvé en ${tEtat} ms`,
        );
      } catch (err) {
        ok06 = false;
        console.log(`  coupure ${i} : ÉCHEC, ${(err as Error).message}`);
      }
    }
    if (reconnexions.length > 0) {
      console.log(
        `  état retrouvé : médiane ${centile(reconnexions, 50)} ms, ` +
          `max ${Math.max(...reconnexions)} ms`,
      );
    }
    console.log(`  ENF-06 (< 10 s) : ${ok06 ? 'respectée' : 'NON respectée'}`);
    process.exitCode = ok03 && ok06 ? 0 : 1;
  } finally {
    clearInterval(emission);
    relais.fermer();
    sockets.forEach((s) => s.close());
    const n = await nettoyer(p, PREFIXE_MESURE);
    console.log(`Comptes de mesure supprimés : ${n}`);
    await p.end();
  }
}

main()
  .then(() => process.exit())
  .catch((err: Error) => {
    console.error(`Erreur : ${err.message}`);
    process.exit(1);
  });
