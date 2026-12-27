import type { CarteEnDirect, EtatCarte, TaxiCarte } from '../api/types';

/**
 * EF-70 (6-D) : apparence des états sur la carte. Chaque état a une forme et une lettre
 * propres : il se lit en noir et blanc et avec un daltonisme. La couleur ne fait qu'aider.
 */
export interface Apparence {
  libelle: string;
  lettre: string;
  couleur: string;
  /** Forme dessinée dans une boîte de 24 × 24. */
  forme: string;
}

export const APPARENCES: Record<EtatCarte, Apparence> = {
  NON_A_JOUR: {
    libelle: 'Position non à jour',
    lettre: '?',
    couleur: '#5b6b7b',
    forme: 'M8 2h8l6 6v8l-6 6H8l-6-6V8z',
  },
  EN_DEVIATION: {
    libelle: 'En déviation',
    lettre: 'D',
    couleur: '#b3261e',
    forme: 'M12 1l11 21H1z',
  },
  A_LA_STATION: {
    libelle: 'À la station',
    lettre: 'S',
    couleur: '#1f4fd8',
    forme: 'M3 3h18v18H3z',
  },
  PLEIN: {
    libelle: 'Plein',
    lettre: 'P',
    couleur: '#8a4b00',
    forme: 'M12 1l11 11-11 11L1 12z',
  },
  EN_ROUTE: {
    libelle: 'En route',
    lettre: 'R',
    couleur: '#2e7d32',
    forme: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z',
  },
};

/** Ordre de la légende : du cas courant au cas à surveiller. */
export const ORDRE_LEGENDE: EtatCarte[] = [
  'EN_ROUTE',
  'A_LA_STATION',
  'PLEIN',
  'EN_DEVIATION',
  'NON_A_JOUR',
];

/** « À surveiller d'abord » : ce qui demande une vérification, puis les taxis pleins. */
const PRIORITES: EtatCarte[] = ['EN_DEVIATION', 'NON_A_JOUR', 'PLEIN', 'EN_ROUTE', 'A_LA_STATION'];

export const parPriorite = (taxis: TaxiCarte[]): TaxiCarte[] =>
  [...taxis].sort((a, b) => PRIORITES.indexOf(a.etat) - PRIORITES.indexOf(b.etat));

/** Précision de la légende, avec les seuils envoyés par l'API (table parametre). */
export function precision(etat: EtatCarte, seuils: CarteEnDirect['seuils']): string | null {
  if (etat === 'NON_A_JOUR') return `aucune position depuis ${seuils.nonAJourS} s ou plus`;
  if (etat === 'EN_DEVIATION') return `hors de sa ligne depuis ${seuils.deviationS} s ou plus`;
  return null;
}

export function compter(taxis: TaxiCarte[]): Record<EtatCarte, number> {
  const n = { NON_A_JOUR: 0, EN_DEVIATION: 0, A_LA_STATION: 0, PLEIN: 0, EN_ROUTE: 0 };
  taxis.forEach((t) => n[t.etat]++);
  return n;
}

const echapper = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Contenu HTML d'un marqueur Leaflet ; le numéro vient de la base, il est échappé. */
export function htmlMarqueur(etat: EtatCarte, numeroTaxi: string): string {
  const a = APPARENCES[etat];
  // Le triangle a son centre de gravité plus bas que les autres formes.
  const y = etat === 'EN_DEVIATION' ? 19 : 16.5;
  return (
    `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">` +
    `<path d="${a.forme}" fill="${a.couleur}" stroke="#fff" stroke-width="1.5"/>` +
    `<text x="12" y="${y}" text-anchor="middle" fill="#fff" font-size="12" font-weight="700" ` +
    `font-family="system-ui, sans-serif">${a.lettre}</text></svg>` +
    `<span>${echapper(numeroTaxi)}</span>`
  );
}

/** Taxis placés ensemble si moins de ~60 m les séparent (degrés de latitude). */
const PROCHE_DEG = 0.0006;
const PAR_RANGEE = 4;

/**
 * Les taxis d'une même station sont au même point : leurs marqueurs se cacheraient. Ils sont
 * rangés en grille, sous le point réel. Renvoie [colonne, rangée] pour chaque taxi à la
 * station ; les autres restent à leur position exacte.
 */
export function rangerStations(taxis: TaxiCarte[]): Map<string, [number, number]> {
  const groupes: { lat: number; lon: number; ids: string[] }[] = [];
  const places = new Map<string, [number, number]>();
  for (const t of taxis) {
    if (!t.position || !t.etats.includes('A_LA_STATION')) continue;
    const { lat, lon } = t.position;
    let g = groupes.find(
      (x) => Math.abs(x.lat - lat) < PROCHE_DEG && Math.abs(x.lon - lon) < PROCHE_DEG,
    );
    if (!g) groupes.push((g = { lat, lon, ids: [] }));
    places.set(t.serviceId, [g.ids.length % PAR_RANGEE, Math.floor(g.ids.length / PAR_RANGEE)]);
    g.ids.push(t.serviceId);
  }
  return places;
}
