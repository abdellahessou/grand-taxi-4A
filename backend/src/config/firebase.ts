import { readFileSync } from 'node:fs';

/*
 * 5E (D1 a). FIREBASE_IDENTIFIANTS : chemin du fichier de clé du compte de service Firebase
 * (secrets/firebase-admin.json, hors de Git et hors de l'image Docker, monté en lecture seule).
 * Vide ou absente : pas de FCM, l'adaptateur « journal » écrit les notifications dans les logs
 * (tests, CI, poste sans projet Firebase).
 */

export interface IdentifiantsFirebase {
  project_id: string;
  client_email: string;
  private_key: string;
}

/**
 * Lit et contrôle la clé. Une variable renseignée mais un fichier absent ou incomplet empêche
 * l'API de démarrer : mieux qu'une API qui tourne en croyant notifier. Le message d'erreur ne
 * reprend jamais le contenu du fichier.
 */
export function lireIdentifiantsFirebase(chemin: unknown): IdentifiantsFirebase | null {
  if (typeof chemin !== 'string' || chemin.trim() === '') return null;
  let brut: string;
  try {
    brut = readFileSync(chemin.trim(), 'utf8');
  } catch {
    throw new Error(`FIREBASE_IDENTIFIANTS : fichier illisible (${chemin.trim()})`);
  }
  let j: Partial<IdentifiantsFirebase>;
  try {
    j = JSON.parse(brut) as Partial<IdentifiantsFirebase>;
  } catch {
    throw new Error('FIREBASE_IDENTIFIANTS : le fichier n’est pas du JSON');
  }
  for (const cle of ['project_id', 'client_email', 'private_key'] as const) {
    if (typeof j[cle] !== 'string' || j[cle].length === 0) {
      throw new Error(
        `FIREBASE_IDENTIFIANTS : champ ${cle} manquant (clé de compte de service attendue)`,
      );
    }
  }
  return j as IdentifiantsFirebase;
}
