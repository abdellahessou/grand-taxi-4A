import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { Api, attendreConnexion, pause } from './api';
import { CandidatApi } from './client';
import {
  chargerLignes,
  creerCompte,
  creerTaxi,
  Identite,
  nettoyer,
  PREFIXE_DIRECT,
  signeur,
} from './comptes';
import { Horloge, statistiquesVides } from './contexte';
import { pointA } from './geometrie';
import { generateur, lireHeure } from './modele';
import { Options } from './options';
import { ReservationApi, TaxiSimule } from './taxi';

const LIGNE_DEMO = 'Agdal → Hay Riad';

/**
 * Scénario de démonstration (soutenance), déterministe : un taxi avec 2 places occupées et un
 * client sur « Agdal → Hay Riad ». Le client cherche de l'arrêt 2 à l'arrêt 4, réserve, le
 * taxi accepte, approche, prend en charge, puis la dépose est détectée (TERMINEE).
 * Avec --absent : le client ne vient pas et le chauffeur le marque absent (NON_PRESENTE).
 * Vérifie que l'ETA de la recherche vient d'OSRM (etaSource = 'osrm'). Renvoie le code de
 * sortie du processus : 0 si tout s'est passé comme prévu, 1 sinon.
 */
export async function demo(p: Pool, o: Options): Promise<number> {
  const t0 = Date.now();
  const log = (m: string) =>
    console.log(`[+${((Date.now() - t0) / 1000).toFixed(1).padStart(5)} s] ${m}`);

  await nettoyer(p, PREFIXE_DIRECT);
  const lignes = await chargerLignes(p);
  const ligne = lignes.find((l) => l.nom === LIGNE_DEMO);
  if (!ligne) throw new Error(`Ligne « ${LIGNE_DEMO} » absente : npm run importer:geojson`);
  const a2 = ligne.arrets.find((a) => a.ordre === 2);
  const a4 = ligne.arrets.find((a) => a.ordre === 4);
  if (!a2 || !a4) throw new Error(`Arrêts 2 et 4 introuvables sur « ${LIGNE_DEMO} »`);

  const { jwt, dureeS } = signeur();
  const c = await p.connect();
  let taxiCree;
  let clientId: string;
  try {
    await c.query('BEGIN');
    taxiCree = await creerTaxi(c, PREFIXE_DIRECT, 0, ligne.id, false);
    clientId = await creerCompte(c, PREFIXE_DIRECT, 1, 'CLIENT');
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }

  const api = new Api(process.env.API_URL ?? 'http://localhost:3000');
  const ctx = {
    api,
    horloge: new Horloge(o.acceleration, lireHeure(o.heure)),
    rng: generateur(o.graine),
    options: { ...o, acceptation: 1 },
    lignes,
    stats: statistiquesVides(),
    presences: new Map<string, boolean>(),
    journal: log,
    bordDeRoute: [],
    arrete: false,
  };
  const taxi = new TaxiSimule(
    0,
    new Identite(taxiCree.utilisateurId, 'CHAUFFEUR', jwt, dureeS),
    taxiCree.vehiculeId,
    ligne,
    ctx,
    { places: 2, abscisse: 0 },
  );
  const client = new Identite(clientId, 'CLIENT', jwt, dureeS);

  await taxi.demarrer();
  log(`Service ouvert sur « ${ligne.nom} » (${Math.round(ligne.longueurM)} m), 2 places occupées`);
  const s = api.socket(client);
  let etatFinal: string | null = null;
  let positionsRecues = 0;
  s.on('reservation', (r: ReservationApi) => {
    log(`Réservation → ${r.etat}`);
    if (['TERMINEE', 'NON_PRESENTE', 'REFUSEE', 'EXPIREE', 'ANNULEE'].includes(r.etat)) {
      etatFinal = r.etat;
    }
  });
  s.on('taxi:position', () => positionsRecues++);
  s.on('taxi:au-point', () => log('Le taxi est au point de prise en charge (attente)'));
  await attendreConnexion(s);
  taxi.lancer();

  // RM-11 (hypothèse) : le taxi n'apparaît dans la recherche qu'une fois sorti de la station.
  while (taxi.abscisseCourante < 300) await pause(200);
  log(`Taxi à ${Math.round(taxi.abscisseCourante)} m de la station`);

  const position = pointA(ligne.trace, ligne.cumul, a2.abscisseM);
  const destination = pointA(ligne.trace, ligne.cumul, a4.abscisseM);
  const rech = await api.appel<{ candidats: CandidatApi[] }>('POST', '/recherches', client, {
    position,
    destination,
    nbPlaces: 1,
  });
  const candidat = rech.corps.candidats?.find((x) => x.serviceId === taxi.serviceId);
  let code = 0;
  if (rech.statut !== 200 || !candidat) {
    log(`ÉCHEC : le taxi n'est pas dans les résultats de la recherche (HTTP ${rech.statut})`);
    code = 1;
  } else {
    log(`Recherche ${a2.nom} → ${a4.nom} : ETA ${candidat.etaS} s, source ${candidat.etaSource}`);
    if (candidat.etaSource !== 'osrm') {
      log(
        "ÉCHEC : l'ETA vient du repli le long du tracé, pas d'OSRM. Vérifier OSRM_URL dans " +
          ".env et que le conteneur osrm répond (docker compose ps), puis relancer l'API.",
      );
      code = 1;
    }
  }

  if (code === 0) {
    const r = await api.appel<ReservationApi>('POST', '/reservations', client, {
      serviceId: taxi.serviceId,
      nbPlaces: 1,
      priseEnCharge: position,
      depose: destination,
      cleIdempotence: randomUUID(),
    });
    if (r.statut !== 201) {
      log(`ÉCHEC : POST /reservations → ${r.statut} ${JSON.stringify(r.corps)}`);
      code = 1;
    } else {
      ctx.presences.set(r.corps.id, !o.absent);
      log(`Réservation ${r.corps.id.slice(0, 8)} créée (DEMANDEE)`);
      const limite = Date.now() + 15 * 60_000;
      while (etatFinal === null && Date.now() < limite) await pause(200);
      const attendu = o.absent ? 'NON_PRESENTE' : 'TERMINEE';
      if (etatFinal !== attendu) {
        log(`ÉCHEC : état final ${etatFinal ?? 'aucun'}, attendu ${attendu}`);
        code = 1;
      }
    }
  }

  await taxi.terminer();
  s.close();
  log(`Positions du taxi reçues par le client : ${positionsRecues}`);
  log(code === 0 ? 'Démo réussie' : 'Démo en échec');
  return code;
}
