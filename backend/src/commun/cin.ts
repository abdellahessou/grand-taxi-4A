/**
 * RM-21. Forme stockée du numéro de CIN : majuscules, sans espaces, 1 ou 2 lettres puis 1 à 6
 * chiffres (contrainte chauffeur_cin_format de la migration 016). Renvoie null sinon.
 */
export function normaliserCin(saisie: string): string | null {
  const cin = saisie.replace(/\s+/g, '').toUpperCase();
  return /^[A-Z]{1,2}[0-9]{1,6}$/.test(cin) ? cin : null;
}

/**
 * RM-21 / EF-53 : forme vue par le SUPPORT. Les 4 premiers caractères restent visibles, les
 * autres sont remplacés par des astérisques (AB123456 → AB12****). Un numéro court garde au
 * moins un caractère masqué.
 */
export function masquerCin(cin: string | null): string | null {
  if (!cin) return null;
  const visibles = Math.min(4, cin.length - 1);
  return cin.slice(0, visibles) + '*'.repeat(cin.length - visibles);
}
