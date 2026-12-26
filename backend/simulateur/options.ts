/*
 * Options de la ligne de commande du simulateur, sans dépendance (pas de yargs) :
 * --cle valeur, ou --drapeau seul. Fonction pure, testée unitairement.
 */

export type Mode = 'direct' | 'nettoyer' | 'historique' | 'demo';

/**
 * 6-0, D2 : comportement des clients du mode direct. app : ils cherchent et réservent par
 * l'API ; signe : ils attendent au bord de la ligne et font signe à chaque taxi qui passe.
 */
export type ModeClient = 'app' | 'signe';

export interface Options {
  mode: Mode;
  /** Nombre total de taxis imposé ; null : taxisParLigne × nombre de lignes actives. */
  taxis: number | null;
  /** Taxis par ligne (calibré en 4D-2 : voir TAXIS_PAR_LIGNE). */
  taxisParLigne: number;
  clients: number;
  /** Facteur d'accélération du temps simulé (×1 à ×20, D13d). */
  acceleration: number;
  /** Durée du mode direct, en minutes réelles. */
  dureeMin: number;
  /** Heure simulée de départ (HH:MM). */
  heure: string;
  /** Mode historique : nombre de jours et premier jour (AAAA-MM-JJ). */
  jours: number;
  debut: string | null;
  /**
   * Mode direct : jour simulé (AAAA-MM-JJ), qui fixe le jour de la semaine et les fériés du
   * taux de demande. Par défaut aujourd'hui : un samedi n'a pas de pointe (modele.ts).
   */
  date: string | null;
  /** Probabilité qu'un chauffeur simulé accepte une demande. */
  acceptation: number;
  /** Probabilité qu'un client simulé soit absent au point de prise en charge. */
  absence: number;
  /** Démo : faire jouer le client absent (NON_PRESENTE, 2 min d'attente réelle). */
  absent: boolean;
  /** Attente à la station imposée (s simulées), à la place du modèle (démos courtes). */
  attenteStationS: number | null;
  graine: number;
  /** 6-0 : clients qui utilisent l'app, ou qui font signe au bord de la route. */
  client: ModeClient;
  /** Places gardées pour l'app au départ en pointe : 0 (6-0), 2 pour rejouer HR-11. */
  placesGardees: number;
  /** Fichier JSON où écrire le bilan (mesures 6-0). */
  sortie: string | null;
  /**
   * 6-C (HR-23) : part des destinations tirées entre 300 et 500 m du tracé de la ligne du
   * client, pour exercer RM-09 (trajets croisés, fin à pied). 0 : toutes sur le tracé (6-0).
   */
  horsCorridor: number;
  /**
   * 6-C : candidat choisi par le client de l'app. meme-ligne (6-0) : le premier taxi à jour de
   * sa ligne, sinon le premier de la liste ; premier : le premier de la liste, comme le
   * proposerait le classement (mesure V1 / V2).
   */
  choix: Choix;
  /** 6-C (RM-16) : déviations par heure simulée, sur toute la flotte. 0 : aucune. */
  deviation: number;
}

export type Choix = 'meme-ligne' | 'premier';

/**
 * Calibrage 6-0 (docs/rapport/resultats-6-0.md) : avec un départ plein de la station, nombre de
 * taxis par ligne pour lequel un client qui fait signe en milieu de ligne attend en pointe
 * autant que dans l'étude simulée (15 à 22 min, U06 à U08). 6 et 8 tombent dans la plage ;
 * 8 est retenu, plus près de son milieu. L'objectif de 4D-2 (moins de 30 % de recherches sans
 * taxi, 12 taxis par ligne) est retiré : il reposait sur HR-11, rejetée par l'encadrant.
 */
export const TAXIS_PAR_LIGNE = 8;

export const DEFAUTS: Options = {
  mode: 'direct',
  taxis: null,
  taxisParLigne: TAXIS_PAR_LIGNE,
  clients: 30,
  acceleration: 1,
  dureeMin: 30,
  heure: '08:00',
  jours: 28,
  debut: null,
  date: null,
  acceptation: 0.9,
  absence: 0.05,
  absent: false,
  attenteStationS: null,
  graine: 42,
  client: 'app',
  placesGardees: 0,
  sortie: null,
  horsCorridor: 0,
  choix: 'meme-ligne',
  deviation: 0,
};

function nombre(cle: string, v: string | undefined, min: number, max: number): number {
  const n = Number(v);
  if (v === undefined || !Number.isFinite(n) || n < min || n > max) {
    throw new Error(`--${cle} attend un nombre entre ${min} et ${max}`);
  }
  return n;
}

export function lireOptions(argv: string[]): Options {
  const o: Options = { ...DEFAUTS };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const suivant = () => argv[++i];
    switch (a) {
      case '--nettoyer':
        o.mode = 'nettoyer';
        break;
      case '--historique':
        o.mode = 'historique';
        break;
      case '--demo':
        o.mode = 'demo';
        break;
      case '--absent':
        o.absent = true;
        break;
      case '--taxis':
        o.taxis = nombre('taxis', suivant(), 1, 100);
        break;
      case '--taxis-par-ligne':
        o.taxisParLigne = nombre('taxis-par-ligne', suivant(), 1, 25);
        break;
      case '--clients':
        o.clients = nombre('clients', suivant(), 1, 500);
        break;
      case '--acceleration':
        o.acceleration = nombre('acceleration', suivant(), 1, 20);
        break;
      case '--duree-min':
        o.dureeMin = nombre('duree-min', suivant(), 1, 24 * 60);
        break;
      case '--heure':
        o.heure = suivant() ?? '';
        if (!/^\d{1,2}:\d{2}$/.test(o.heure)) throw new Error('--heure attend HH:MM');
        break;
      case '--jours':
        o.jours = nombre('jours', suivant(), 1, 366);
        break;
      case '--debut':
        o.debut = suivant() ?? '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(o.debut)) throw new Error('--debut attend AAAA-MM-JJ');
        break;
      case '--date':
        o.date = suivant() ?? '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw new Error('--date attend AAAA-MM-JJ');
        break;
      case '--acceptation':
        o.acceptation = nombre('acceptation', suivant(), 0, 1);
        break;
      case '--absence':
        o.absence = nombre('absence', suivant(), 0, 1);
        break;
      case '--attente-station-s':
        o.attenteStationS = nombre('attente-station-s', suivant(), 0, 7200);
        break;
      case '--mode': {
        const m = suivant();
        if (m !== 'app' && m !== 'signe') throw new Error('--mode attend app ou signe');
        o.client = m;
        break;
      }
      case '--places-gardees':
        o.placesGardees = nombre('places-gardees', suivant(), 0, 6);
        break;
      case '--sortie':
        o.sortie = suivant() ?? '';
        if (!o.sortie) throw new Error('--sortie attend un chemin de fichier');
        break;
      case '--hors-corridor':
        o.horsCorridor = nombre('hors-corridor', suivant(), 0, 1);
        break;
      case '--choix': {
        const c = suivant();
        if (c !== 'meme-ligne' && c !== 'premier') {
          throw new Error('--choix attend meme-ligne ou premier');
        }
        o.choix = c;
        break;
      }
      case '--deviation':
        o.deviation = nombre('deviation', suivant(), 0, 120);
        break;
      case '--graine':
        o.graine = nombre('graine', suivant(), 0, 2 ** 31);
        break;
      default:
        throw new Error(`Option inconnue : ${a}`);
    }
  }
  return o;
}

/** Nombre de taxis à créer : --taxis s'il est donné, sinon --taxis-par-ligne × lignes. */
export function nombreTaxis(o: Options, nbLignes: number): number {
  return o.taxis ?? o.taxisParLigne * nbLignes;
}

/** Démo sur émulateur : place du client sur « Agdal → Hay Riad » (6,3 km), en mètres. */
export const ABSCISSE_CLIENT_DEMO_M = 2500;
/** Le taxi de démo part après la sortie de station (300 m), sinon le client ne le voit pas (RM-11). */
const DEPART_DEMO_MIN_M = 400;

/** --distance-m : distance entre le taxi de démo et le client au départ, 400 m par défaut. */
export function lireDistanceDemo(texte: string | undefined): number {
  const m = Number(texte ?? 400);
  const max = ABSCISSE_CLIENT_DEMO_M - DEPART_DEMO_MIN_M;
  if (!Number.isInteger(m) || m < 200 || m > max) {
    throw new Error(`--distance-m attend un entier de 200 à ${max}`);
  }
  return m;
}
