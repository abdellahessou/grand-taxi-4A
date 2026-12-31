/** Formes JSON renvoyées par l'API (routes /admin, /lignes, /reservations). */

export type StatutValidation = 'EN_ATTENTE' | 'VALIDE' | 'REFUSE';

export interface ChauffeurDossier {
  id: string;
  utilisateurId: string;
  telephone: string;
  prenom: string | null;
  nom: string | null;
  /** RM-21 : la route est réservée à l'ADMIN, le CIN y est donc en entier. */
  cin: string | null;
  /** D3 a : numéro du permis de confiance. */
  numeroPermis: string;
  permisFin: string | null;
  statut: StatutValidation;
  suspendu: boolean;
  vehicules: {
    id: string;
    immatriculation: string;
    numeroTaxi: string;
    capacite: number;
    statut: StatutValidation;
    agrement: {
      id: string;
      numero: string;
      statut: StatutValidation;
      dateFin: string;
      titulaire: string;
    };
  }[];
}

export interface LigneResume {
  id: string;
  nom: string;
  sens: 'ALLER' | 'RETOUR';
  ville: string;
  longueurM: number;
  tarifDh: number;
  tarifNuitDh: number | null;
  active: boolean;
}

export interface LigneDetail extends LigneResume {
  trace: { type: 'LineString'; coordinates: [number, number][] };
  arrets: {
    id: string;
    nom: string;
    ordre: number;
    abscisseM?: number;
    position: { type: 'Point'; coordinates: [number, number] };
  }[];
  /** 6-B : dernière modification depuis le back-office (téléphone de l'auteur). */
  modification?: { par: string | null; le: string | null };
}

/** EF-72 (6-B) : un changement de tarif d'une ligne. */
export interface ChangementTarif {
  id: number;
  ancienJourDh: number;
  ancienNuitDh: number | null;
  nouveauJourDh: number;
  nouveauNuitDh: number | null;
  modifiePar: string | null;
  modifieLe: string;
}

/** 6-B : service ouvert renvoyé avec un 409 SERVICES_OUVERTS. */
export interface ServiceOuvert {
  serviceId: string;
  numeroTaxi: string;
  telephoneChauffeur: string | null;
  debut: string;
}

/** 6-B : GET /moi pour l'ADMIN et le SUPPORT. */
export interface Profil {
  id: string;
  role: 'CLIENT' | 'CHAUFFEUR' | 'ADMIN' | 'SUPPORT';
  telephone: string;
  prenom: string | null;
  nom: string | null;
  creeLe: string;
}

export interface Ville {
  id: string;
  nom: string;
  lignes: number;
  lignesActives: number;
}

export interface Parametre {
  cle: string;
  valeur: number;
  min: number;
  max: number;
  unite: string;
  libelle: string;
  modifieLe: string;
  modifiePar: string | null;
}

export interface Statistiques {
  du: string;
  au: string;
  total: number;
  /** Part de « total » créée par le simulateur (historique, flotte, démo). */
  simulees: number;
  /** EF-89 : réservations nées d'une proposition du chauffeur, hors des deux taux ci-dessous. */
  propositions: number;
  tauxExpiration: number;
  tauxRefus: number;
  parLigne: {
    ligneId: string;
    nom: string;
    total: number;
    terminees: number;
    refusees: number;
    expirees: number;
    annulees: number;
    nonPresentees: number;
    placesTransportees: number;
    tauxExpiration: number;
    tauxRefus: number;
  }[];
  parCreneau: { ligneId: string; heure: number; total: number }[];
}

/** EF-45 (6-E) : MAE du modèle et des deux références, en demandes par heure et par ligne. */
export interface Erreurs {
  modele: number;
  referenceJour: number;
  referenceType: number;
}

/** Créneau d'une heure ; sans « reelles » pour les jours qui suivent l'historique. */
export interface CreneauPrevu {
  ligneId: string;
  debut: string;
  prevues: number;
  reelles?: number;
}

export interface SemainePrevue {
  du: string;
  au: string;
  creneaux: CreneauPrevu[];
}

export type PrevisionDemande =
  | { etat: 'AUCUNE' | 'PERIMEE' }
  | {
      etat: 'PRETE';
      lignes: { id: string; nom: string }[];
      mae: { global: Erreurs; parLigne: ({ ligneId: string } & Erreurs)[] };
      test: SemainePrevue;
      suivante: SemainePrevue;
    };

export interface Compte {
  id: string;
  /** null seulement pour un compte supprimé, que l'API ne liste plus (D7 a). */
  telephone: string | null;
  role: 'CLIENT' | 'CHAUFFEUR' | 'ADMIN' | 'SUPPORT';
  prenom?: string | null;
  nom?: string | null;
  /** RM-21 : chauffeurs seulement ; en entier pour l'ADMIN, masqué (AB12****) pour le SUPPORT. */
  cin?: string | null;
  motDePasseTemporaire?: boolean;
  suspendu: boolean;
  creeLe: string;
}

/** EF-32 : nombres de comptes de la même recherche, sans la limite de 50 de la liste. */
export interface CompteursComptes {
  total: number;
  actifs: number;
  suspendus: number;
}

/** RM-20 : réponse de la création d'un chauffeur et de la réinitialisation par le support. */
export interface MotDePasseTemporaire {
  motDePasseTemporaire: string;
  expireLe: string;
}

/** EF-50 : formulaire de création d'un compte chauffeur (D2 a). */
export interface CreationChauffeur {
  prenom: string;
  nom: string;
  cin: string;
  telephone: string;
  permisConfiance: { numero: string; dateFin: string };
  vehicule: { immatriculation: string; numeroTaxi: string; capacite?: number };
  agrement: { numero: string; dateFin: string; titulaireNom: string; titulaireTelephone?: string };
}

export interface ChauffeurCree extends MotDePasseTemporaire {
  chauffeur: { id: string; utilisateurId: string; statut: StatutValidation };
  agrement: { id: string; numero: string; statut: StatutValidation; existant: boolean };
  vehicule: { id: string; immatriculation: string; statut: StatutValidation; existant: boolean };
}

/** EF-54 / RM-22 : pièce qui expire dans les 30 jours ou a expiré. */
export interface Echeance {
  type: 'PERMIS' | 'AGREMENT';
  dateFin: string;
  joursRestants: number;
  chauffeur: { id: string; utilisateurId: string; prenom: string | null; nom: string | null; telephone: string } | null;
  agrement: {
    id: string;
    numero: string;
    titulaire: string;
    immatriculation: string | null;
    numeroTaxi: string | null;
  } | null;
}

export type StatutSignalement = 'OUVERT' | 'TRAITE' | 'CLASSE';

/** Client ou chauffeur d'un signalement. Prénom et nom sont vides pour un compte sans nom. */
export interface PersonneSuivie {
  id: string;
  telephone: string;
  prenom?: string | null;
  nom?: string | null;
  suspendu: boolean;
}

/** Nombre de signalements par statut, sans la limite de 200 de la liste. */
export type CompteursSignalements = Record<'total' | StatutSignalement, number>;

export interface Signalement {
  id: string;
  motif: string;
  statut: StatutSignalement;
  reservationId: string | null;
  creeLe: string;
  traiteLe: string | null;
  traitePar: string | null;
  auteur: PersonneSuivie;
  chauffeur: PersonneSuivie & { chauffeurId: string };
}

export interface Evaluation {
  reservationId: string;
  note: number;
  masquee: boolean;
  creeLe: string;
  clientTelephone: string;
  clientPrenom: string | null;
  clientNom: string | null;
  ligneNom: string;
  chauffeur: {
    id: string;
    telephone: string;
    prenom: string | null;
    nom: string | null;
    noteMoyenne: number | null;
  };
}

/** GET /admin/evaluations/resume : la moyenne et la répartition ne comptent que les notes visibles. */
export interface ResumeEvaluations {
  total: number;
  visibles: number;
  masquees: number;
  moyenne: number | null;
  repartition: Record<'1' | '2' | '3' | '4' | '5', number>;
}

export interface ClientAnnulations {
  utilisateurId: string;
  telephone: string;
  prenom: string | null;
  nom: string | null;
  suspendu: boolean;
  annulations: number;
  derniere: string | null;
}

export interface ReservationDetail {
  id: string;
  etat: string;
  nbPlaces: number;
  numeroTaxi: string;
  ligneNom: string;
  demandeeLe: string;
  motifAnnulation: string | null;
  transitions: { de: string | null; vers: string; acteur: string; horodatage: string }[];
}

/** EF-70 (6-D) : états d'un taxi sur la carte en direct. */
export type EtatCarte = 'NON_A_JOUR' | 'EN_DEVIATION' | 'A_LA_STATION' | 'PLEIN' | 'EN_ROUTE';

export interface TaxiCarte {
  serviceId: string;
  numeroTaxi: string;
  ligneId: string;
  ligneNom: string;
  capacite: number;
  placesLibres: number;
  /** État du marqueur : le plus prioritaire de etats. */
  etat: EtatCarte;
  etats: EtatCarte[];
  /** null : le serveur n'a aucune position pour ce taxi. */
  position: { lat: number; lon: number } | null;
  agePositionS: number | null;
  retireDeLaRecherche: boolean;
}

export interface CarteEnDirect {
  releveLe: string;
  /** Seuils de la table parametre : l'écran les affiche, il ne les connaît pas d'avance. */
  seuils: { nonAJourS: number; retraitS: number; deviationS: number };
  taxis: TaxiCarte[];
}
