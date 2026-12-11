import { randomUUID } from 'node:crypto';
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
 * D14d / ENF-03 : délai entre l'envoi d'une position par l'app chauffeur et sa réception par
 * le client qui suit ce taxi (cible : p95 < 3 s sur un réseau normal).
 *
 *   npm run mesure:temps-reel [-- --positions 200 --taxis-fond 10]
 *
 * Montage : un taxi mesuré, avec une réservation ACCEPTEE d'un client abonné, et des taxis de
 * fond qui envoient eux aussi une position toutes les 1,1 s, pour que le serveur ne traite pas
 * un seul flux. Le délai mesuré va de l'horodatage mis par l'émetteur à la réception de
 * « taxi:position » par le client : validation, PostGIS, Redis, pub/sub et socket.io compris.
 * Émetteur et client tournent sur la même machine (même horloge, pas de décalage). L'affichage
 * dans l'app Flutter n'est pas compris : il sera mesuré avec les apps (S8–S10).
 * Les comptes (+21269992…) sont supprimés à la fin, même en cas d'erreur.
 */

const INTERVALLE_MS = 1100;

function lire(argv: string[]): { positions: number; fond: number } {
  const r = { positions: 200, fond: 10 };
  for (let i = 0; i < argv.length; i++) {
    const v = Number(argv[i + 1]);
    if (argv[i] === '--positions' && Number.isInteger(v) && v >= 10 && v <= 5000) r.positions = v;
    else if (argv[i] === '--taxis-fond' && Number.isInteger(v) && v >= 0 && v <= 50) r.fond = v;
    else throw new Error(`Option invalide : ${argv[i]} (--positions 10–5000, --taxis-fond 0–50)`);
    i++;
  }
  return r;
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
  const { positions, fond } = lire(process.argv.slice(2));
  const api = new Api(process.env.API_URL ?? 'http://localhost:3000');
  const p = pool();
  const sockets: Socket[] = [];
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
    const ok = p95 !== null && p95 < 3000 && delais.length >= positions * 0.95;
    console.log(`  ENF-03 (p95 < 3000 ms) : ${ok ? 'respectée' : 'NON respectée'}`);
    process.exitCode = ok ? 0 : 1;
  } finally {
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
