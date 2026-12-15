/** Formes JSON renvoyées par l'API (routes /admin, /lignes, /reservations). */

export type StatutValidation = 'EN_ATTENTE' | 'VALIDE' | 'REFUSE';

export interface ChauffeurDossier {
  id: string;
  utilisateurId: string;
  telephone: string;
  numeroPermis: string;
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
  arrets: { id: string; nom: string; ordre: number; position: { type: 'Point'; coordinates: [number, number] } }[];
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
  prevision: { ligneId: string; heure: number; passagers: number }[];
}

export interface Compte {
  id: string;
  telephone: string;
  role: 'CLIENT' | 'CHAUFFEUR' | 'ADMIN' | 'SUPPORT';
  suspendu: boolean;
  creeLe: string;
}

export type StatutSignalement = 'OUVERT' | 'TRAITE' | 'CLASSE';

export interface Signalement {
  id: string;
  motif: string;
  statut: StatutSignalement;
  reservationId: string | null;
  creeLe: string;
  traiteLe: string | null;
  traitePar: string | null;
  auteur: { id: string; telephone: string; suspendu: boolean };
  chauffeur: { id: string; chauffeurId: string; telephone: string; suspendu: boolean };
}

export interface Evaluation {
  reservationId: string;
  note: number;
  masquee: boolean;
  creeLe: string;
  clientTelephone: string;
  ligneNom: string;
  chauffeur: { id: string; telephone: string; noteMoyenne: number | null };
}

export interface ClientAnnulations {
  utilisateurId: string;
  telephone: string;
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
