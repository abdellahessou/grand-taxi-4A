/**
 * Dates affichées à l'heure de Rabat. Depuis le 20/09/2026, l'heure légale de Rabat est UTC
 * (décision de 4D) : on affiche donc l'heure UTC, sans fuseau calculé par une bibliothèque.
 */
export function dateHeure(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** Jour seul, au format 27/12/2026 (date ou date et heure ISO). */
export const jour = (iso: string | null) => dateHeure(iso).slice(0, 10);

/** « 27/12/2026 à 17:20 », ou « 27/12 à 17:20 » dans une liste. */
export function jourEtHeure(iso: string, court = false): string {
  const [j = '', h = ''] = dateHeure(iso).split(' ');
  return `${court ? j.slice(0, 5) : j} à ${h}`;
}

/** Texte en minuscules et sans accents, pour chercher dans une liste déjà chargée. */
export const sansAccents = (texte: string) =>
  texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Partie d'une personne que l'API peut laisser vide : compte créé sans nom, ou anonymisé. */
export interface Personne {
  prenom?: string | null;
  nom?: string | null;
  telephone: string | null;
}

/** « Salma Bennani », ou une chaîne vide si le compte n'a ni prénom ni nom. */
export const nomComplet = (p: Omit<Personne, 'telephone'>): string =>
  [p.prenom, p.nom]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(' ');

/** « 1 compte », « 3 comptes », « 2 197 demandes ». */
export const quantite = (n: number, un: string, plusieurs = `${un}s`) =>
  `${nombre(n, 0)} ${n > 1 ? plusieurs : un}`;

/** Nombre avec la virgule décimale française ; [decimales] fixe leur nombre. */
export const nombre = (n: number, decimales: number) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

/** Heure de Rabat à la seconde (6-D, relevés de la carte en direct). */
export function heure(iso: string): string {
  return new Date(iso).toISOString().slice(11, 19);
}

/** Ancienneté lisible : « 8 s », « 2 min 05 s ». */
export function duree(s: number): string {
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

/** « +212600000008 » devient « +212 600 00 00 08 » ; un autre format reste tel quel. */
export function telephoneLisible(telephone: string | null): string {
  if (!telephone) return '—';
  return telephone.replace(/^(\+212)(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4 $5');
}

export const LIBELLES_STATUT: Record<string, string> = {
  EN_ATTENTE: 'En attente',
  VALIDE: 'Validé',
  REFUSE: 'Refusé',
  OUVERT: 'Ouvert',
  TRAITE: 'Traité',
  CLASSE: 'Classé sans suite',
};

export const LIBELLES_MOTIF: Record<string, string> = {
  CONDUITE_DANGEREUSE: 'Conduite dangereuse',
  COMPORTEMENT: 'Comportement',
  TARIF_NON_RESPECTE: 'Tarif non respecté',
  ABSENT_AU_RENDEZ_VOUS: 'Absent au rendez-vous',
  AUTRE: 'Autre',
};

/** Acteurs des transitions et rôles des comptes, à l'intérieur d'une phrase. */
export const LIBELLES_ACTEUR: Record<string, string> = {
  CLIENT: 'client',
  CHAUFFEUR: 'chauffeur',
  SYSTEME: 'système',
};

/** Jour UTC au format AAAA-MM-JJ, décalé de [jours]. */
export function jourUtc(jours = 0, depuis = new Date()): string {
  return new Date(depuis.getTime() + jours * 86_400_000).toISOString().slice(0, 10);
}
