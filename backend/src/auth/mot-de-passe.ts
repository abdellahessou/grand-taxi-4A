import { randomBytes, scrypt, ScryptOptions, timingSafeEqual } from 'node:crypto';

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
