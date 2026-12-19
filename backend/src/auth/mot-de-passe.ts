import { randomBytes, randomInt, scrypt, ScryptOptions, timingSafeEqual } from 'node:crypto';

// D1a : scrypt de node:crypto. Paramètres minimum recommandés par l'OWASP
// (Password Storage Cheat Sheet) : N = 2^17, r = 8, p = 1, soit 128 Mio par hachage.
const N = 2 ** 17;
const R = 8;
const P = 1;
const LONGUEUR = 64;
const MAXMEM = 256 * 1024 * 1024;

function deriver(motDePasse: string, sel: Buffer, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(motDePasse, sel, LONGUEUR, opts, (err, cle) => (err ? reject(err) : resolve(cle)));
  });
}

/** Format stocké : scrypt$N$r$p$sel$hash (base64). Les paramètres voyagent avec le hash pour pouvoir les durcir plus tard. */
export async function hacherMotDePasse(motDePasse: string): Promise<string> {
  const sel = randomBytes(16);
  const cle = await deriver(motDePasse, sel, { N, r: R, p: P, maxmem: MAXMEM });
  return ['scrypt', N, R, P, sel.toString('base64'), cle.toString('base64')].join('$');
}

export async function verifierMotDePasse(motDePasse: string, stocke: string): Promise<boolean> {
  const [algo, n, r, p, sel, hash] = stocke.split('$');
  if (algo !== 'scrypt' || !sel || !hash) return false;
  const attendu = Buffer.from(hash, 'base64');
  const cle = await deriver(motDePasse, Buffer.from(sel, 'base64'), {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAXMEM,
  });
  // Comparaison en temps constant : la durée ne révèle pas combien d'octets correspondent.
  return cle.length === attendu.length && timingSafeEqual(cle, attendu);
}

/** D9 a (6-A) : longueur minimale et maximale, les mêmes dans les deux apps et le back-office. */
export const MDP_LONGUEUR_MIN = 8;
export const MDP_LONGUEUR_MAX = 128;

/**
 * D9 a (6-A) : règles du mot de passe, renvoyées une par une pour que l'app puisse les afficher.
 * 8 à 128 caractères, et différent du numéro de téléphone (sous toutes ses formes : un mot de
 * passe égal à « 0612345678 » est refusé pour le compte +212612345678).
 * Renvoie la liste des règles non respectées (vide si le mot de passe est accepté).
 */
export function reglesNonRespectees(motDePasse: string, telephone: string | null): string[] {
  const erreurs: string[] = [];
  if (motDePasse.length < MDP_LONGUEUR_MIN) erreurs.push(`Au moins ${MDP_LONGUEUR_MIN} caractères`);
  if (motDePasse.length > MDP_LONGUEUR_MAX) erreurs.push(`Au plus ${MDP_LONGUEUR_MAX} caractères`);
  if (telephone) {
    const neuf = telephone.replace(/^\+212/, '');
    const chiffres = motDePasse.replace(/[\s.\-()+]/g, '');
    if ([neuf, `0${neuf}`, `212${neuf}`, `00212${neuf}`].includes(chiffres)) {
      erreurs.push('Différent du numéro de téléphone');
    }
  }
  return erreurs;
}

// Sans 0/O, 1/l/I : le mot de passe temporaire est lu à voix haute ou recopié depuis un SMS.
const ALPHABET_TEMPORAIRE = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
export const MDP_TEMPORAIRE_LONGUEUR = 10;

/** RM-20 : mot de passe temporaire tiré avec crypto.randomInt (pas Math.random). */
export function genererMotDePasseTemporaire(): string {
  let mdp = '';
  for (let i = 0; i < MDP_TEMPORAIRE_LONGUEUR; i++) {
    mdp += ALPHABET_TEMPORAIRE[randomInt(ALPHABET_TEMPORAIRE.length)];
  }
  return mdp;
}
