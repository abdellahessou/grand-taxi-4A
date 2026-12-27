/**
 * Recherche par texte du back-office. Tout passe en paramètre de requête ; ces fonctions ne
 * font que préparer la valeur et l'expression SQL autour d'une colonne fixe.
 */

/** % et _ sont des jokers de LIKE : tapés par l'utilisateur, ils restent du texte. */
export function motifLike(saisie: string): string {
  return `%${saisie.replace(/[\\%_]/g, '\\$&')}%`;
}

/**
 * Texte en minuscules et sans accents, avec les seules fonctions de PostgreSQL : normalize(NFD)
 * sépare la lettre de son accent, que regexp_replace retire. L'extension unaccent demanderait
 * une migration.
 */
export const sansAccents = (sql: string) =>
  `lower(regexp_replace(normalize(${sql}, NFD), '[\\u0300-\\u036f]', '', 'g'))`;

/**
 * Motifs d'une recherche par une partie du téléphone. Les numéros sont stockés en +212… : un
 * début national (0612…) cherche aussi la forme internationale (+212612…).
 */
export function motifsTelephone(saisie: string | undefined): string[] | null {
  if (!saisie) return null;
  const motifs = [motifLike(saisie)];
  if (/^0[67]/.test(saisie)) motifs.push(`+212${saisie.slice(1)}%`);
  return motifs;
}
