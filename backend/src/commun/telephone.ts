/**
 * EF-01 : le téléphone sert d'identifiant. On le stocke sous une seule forme (+2126XXXXXXXX
 * ou +2127XXXXXXXX) pour que "06 12 34 56 78" et "+212612345678" désignent le même compte.
 * Renvoie null si le numéro n'est pas un mobile marocain.
 */
export function normaliserTelephone(saisie: string): string | null {
  const chiffres = saisie.replace(/[\s.\-()]/g, '');
  const m = /^(?:\+212|00212|212|0)([67]\d{8})$/.exec(chiffres);
  return m ? `+212${m[1]}` : null;
}
