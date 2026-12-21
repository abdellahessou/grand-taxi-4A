import { Api, pause } from './api';
import { LigneSimulee } from './comptes';
import { Options } from './options';

/**
 * Temps simulé (D13d) : facteur d'accélération ×1 à ×20 appliqué aux durées du modèle
 * (trajets, attentes à la station et aux arrêts, délai d'acceptation, rythme des demandes).
 * Les délais imposés par le serveur restent en temps réel : expiration d'une demande (30 s),
 * attente avant « client absent » (120 s), seuils ENF-05 (20 s, 60 s).
 */
export class Horloge {
  private readonly debutReel = Date.now();

  constructor(
    readonly acceleration: number,
    /** Heure simulée au lancement, en minutes depuis minuit. */
    private readonly debutMinutes: number,
  ) {}

  /** Secondes simulées depuis le lancement. */
  ecouleesS(): number {
    return ((Date.now() - this.debutReel) * this.acceleration) / 1000;
  }

  /** Heure simulée, en minutes depuis minuit (pour les pointes HR-7). */
  minutesDuJour(): number {
    return (this.debutMinutes + this.ecouleesS() / 60) % 1440;
  }

  /** Durée réelle (ms) de s secondes simulées. */
  reelMs(s: number): number {
    return (s * 1000) / this.acceleration;
  }

  attendre(s: number): Promise<void> {
    return pause(Math.max(1, this.reelMs(s)));
  }

  /**
   * Pas d'envoi en mouvement : 5 s simulées (ENF-04), mais jamais moins de 1,1 s réelle, car le
   * serveur ignore une position arrivée moins de 1 s après la précédente (D6d). Au-delà de ×4,
   * une position couvre donc plus de 5 s simulées.
   */
  pasMs(): number {
    return Math.max(1100, this.reelMs(5));
  }
}

/** 6-0 : issue d'une demande planifiée, pour la comparaison app / signe. */
export interface ResultatDemande {
  /** Instant de la demande (s simulées depuis le lancement) et heure de pointe ou non. */
  tS: number;
  pointe: boolean;
  issue: 'servi' | 'abandon' | 'absent' | 'interrompu';
  /** Servi : de la demande à la montée dans le taxi (s simulées). */
  attenteS?: number;
  /** Mode signe : taxis passés devant le client sans assez de places. */
  pleinsVus?: number;
  /** Mode app : arrivée réelle − ETA annoncée à la réservation (s simulées). */
  ecartEtaS?: number;
  /** Mode app : décomposition de l'attente (6-0, confirmation à ×5). */
  decomposition?: DecompositionApp;
  /** 6-C (HR-23) : destination tirée hors du corridor de la ligne du client. */
  horsCorridor?: boolean;
  /** 6-C : taxi choisi d'une autre ligne que celle du client. */
  autreLigne?: boolean;
  /** 6-C (RM-09) : trajet croisé et marches du candidat réservé (m, à vol d'oiseau). */
  croise?: boolean;
  marcheDepartM?: number;
  marcheArriveeM?: number;
  /** 6-C : temps à bord, de la montée à la dépose (TERMINEE), en s simulées. */
  trajetS?: number;
}

/**
 * 6-0 : où passe l'attente d'un client de l'app. Pour un client servi,
 * rechercheS + tempsEchecsS + acceptationS + approcheS = attenteS (s simulées).
 */
export interface DecompositionApp {
  /** Appels POST /recherches, dont ceux qui n'ont rendu aucun taxi à jour. */
  recherches: number;
  recherchesVides: number;
  /** Réservations refusées dès la création (409 : places prises ou taxi passé ; 400). */
  creationsRefusees: number;
  /** Réservations créées puis terminées sans montée, avant la relance. */
  echecs: { REFUSEE: number; EXPIREE: number; ANNULEE: number };
  /** Temps passé dans ces réservations, de leur création à leur fin. */
  tempsEchecsS: number;
  /** Première recherche → création de la réservation finale, hors tempsEchecsS. */
  rechercheS?: number;
  /** Réservation finale : création → acceptation par le chauffeur. */
  acceptationS?: number;
  /** Réservation finale : acceptation → À bord (approche du taxi et prise en charge). */
  approcheS?: number;
}

/**
 * 6-0, mode signe : client qui attend au bord de la ligne et fait signe. Les taxis qui
 * passent devant lui le prennent s'ils ont assez de places (TaxiSimule), sinon il les compte.
 */
export interface Signeur {
  ligneId: string;
  abscisse: number;
  abscisseDepose: number;
  nbPlaces: number;
  pleinsVus: number;
  /** Pris par un taxi ou parti (abandon, fin de simulation) : plus personne ne s'arrête. */
  termine: boolean;
  /** Appelé par le taxi qui le prend, à son arrivée devant lui. */
  monter: () => void;
}

/** Compteurs affichés à la fin d'une simulation. */
export interface Statistiques {
  demandes: number;
  sansTaxi: number;
  /** Mêmes compteurs pour les seules demandes faites en heure de pointe (HR-7). */
  pointe: { demandes: number; sansTaxi: number };
  creationsRefusees: number;
  etats: Record<string, number>;
  etaSource: { osrm: number; trace: number };
  positions: number;
  positionsIgnorees: number;
  montees: number;
  descentes: number;
  /** 6-0 : une entrée par demande planifiée traitée par un client. */
  resultats: ResultatDemande[];
  /** Demandes planifiées sans client libre pour les jouer. */
  perdues: number;
  /** Recherches relancées (D3 : toutes les 30 s, jusqu'à 30 min). */
  relances: number;
  /**
   * 6-C : recherches avec au moins un taxi à jour, et parmi elles celles où le premier taxi
   * n'est pas celui que le classement V1 (ETA puis note) aurait mis en tête.
   */
  classement: {
    recherches: number;
    premierDifferentDeV1: number;
    /** Recherches avec au moins deux taxis à jour, et avec des taxis d'au moins deux lignes. */
    plusieurs: number;
    plusieursLignes: number;
  };
  /** 6-C (RM-16) : mesures des déviations. */
  deviation: StatsDeviation;
}

/** 6-C (RM-16) : déviations jouées par les taxis et réponses du serveur. */
export interface StatsDeviation {
  /** Déviations demandées par le planificateur, puis effectivement jouées. */
  demandees: number;
  jouees: number;
  /** Première position à plus de corridor_m (horsTrace) → enDeviation, en s réelles. */
  delaisDetectionS: number[];
  /** Positions sur le tracé (jonction comprise) jusqu'à la fin de la déviation (attendu : 1). */
  positionsRetour: number[];
  /** Déviations jouées sans détection (détour trop court pour deviation_s). */
  nonDetectees: number;
  /** Hors déviation jouée : positions déclarées hors tracé, entrées en déviation. */
  positionsHorsTrace: number;
  faussesAlertes: number;
}

export function statistiquesVides(): Statistiques {
  return {
    demandes: 0,
    sansTaxi: 0,
    pointe: { demandes: 0, sansTaxi: 0 },
    creationsRefusees: 0,
    etats: {},
    etaSource: { osrm: 0, trace: 0 },
    positions: 0,
    positionsIgnorees: 0,
    montees: 0,
    descentes: 0,
    resultats: [],
    perdues: 0,
    relances: 0,
    classement: { recherches: 0, premierDifferentDeV1: 0, plusieurs: 0, plusieursLignes: 0 },
    deviation: {
      demandees: 0,
      jouees: 0,
      delaisDetectionS: [],
      positionsRetour: [],
      nonDetectees: 0,
      positionsHorsTrace: 0,
      faussesAlertes: 0,
    },
  };
}

/** Ce que partagent les taxis et les clients d'une même simulation. */
export interface Contexte {
  api: Api;
  horloge: Horloge;
  rng: () => number;
  options: Options;
  lignes: LigneSimulee[];
  stats: Statistiques;
  /** Réservation → le client sera-t-il au point de prise en charge ? (tiré par le client) */
  presences: Map<string, boolean>;
  journal: (message: string) => void;
  /** 6-0, mode signe : clients qui attendent au bord de la route. */
  bordDeRoute: Signeur[];
  /** Fin de simulation demandée : les clients ne relancent plus. */
  arrete: boolean;
}
