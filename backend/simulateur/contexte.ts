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
}
