/*
 * 5D : adresse réelle du client derrière nginx (back-office). Sans elle, la limite de
 * 5 requêtes par minute sur /auth (D9a) comptait l'adresse du conteneur nginx, donc tous les
 * comptes du back-office ensemble.
 *
 * TRUST_PROXY=1 : Express fait confiance à un seul proxy, celui qui est juste devant l'API.
 * req.ip devient alors la dernière adresse de X-Forwarded-For, celle que nginx a ajoutée ; une
 * adresse inventée par le client plus à gauche dans l'en-tête est ignorée.
 * Vide ou absente : aucune confiance, req.ip reste l'adresse de la connexion (API appelée
 * directement, comme par les apps mobiles en développement).
 */

/** Lit TRUST_PROXY : null si vide, sinon un nombre de proxys entre 1 et 5. */
export function lireTrustProxy(valeur: unknown): number | null {
  if (valeur === undefined || valeur === null) return null;
  const texte = String(valeur).trim();
  if (texte === '') return null;
  const n = Number(texte);
  if (!Number.isInteger(n) || n < 1 || n > 5) {
    throw new Error(
      `TRUST_PROXY invalide : « ${texte} ». Attendu : vide, ou le nombre de proxys devant l'API (1 derrière nginx)`,
    );
  }
  return n;
}
