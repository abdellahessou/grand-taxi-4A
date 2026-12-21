import { Bbox, lireBbox } from '../lignes/geojson';
import { lireOriginesCors } from './cors';
import { lireIdentifiantsFirebase } from './firebase';
import { lireTrustProxy } from './proxy';
import { AdaptateurSms, lireAdaptateurSms } from '../sms/sms';

export interface Configuration {
  port: number;
  databaseUrl: string;
  redisUrl: string;
  jwtSecret: string;
  jwtAccesDureeS: number;
  jwtRefreshDureeS: number;
  /** D6d : rectangle de la ville, pour rejeter une position aberrante. */
  rabatBbox: Bbox;
  /** D8d / D9d : OSRM pour les ETA. Facultatif : sans lui, ETA le long du tracé. */
  osrmUrl: string | null;
  /** 5A (D5) : origines autorisées par CORS (REST et socket.io). Vide : CORS désactivé. */
  corsOrigines: string[];
  /** 5D : nombre de proxys de confiance devant l'API (1 derrière nginx), ou null. */
  trustProxy: number | null;
  /** 5E (D1 a) : chemin de la clé du compte de service Firebase, ou null (journal). */
  firebaseIdentifiants: string | null;
  /** 6-A (EF-52) : adaptateur d'envoi des SMS ; « journal » seulement en V1. */
  smsAdaptateur: AdaptateurSms;
  /**
   * 6-C : version du classement (v2 par défaut) et poids du coût V2. Ne servent qu'aux mesures
   * du simulateur (comparaison V1 / V2, sensibilité) ; les poids restent fixes en service (D7).
   */
  classement: 'v1' | 'v2';
  poidsClassement: { attente: number; aBord: number; marche: number } | null;
}

/** CLASSEMENT : « v1 » ou « v2 » (défaut). */
export function lireClassement(v: unknown): 'v1' | 'v2' {
  if (v === undefined || v === '') return 'v2';
  if (v === 'v1' || v === 'v2') return v;
  throw new Error(`CLASSEMENT invalide : ${String(v)} (v1 ou v2)`);
}

/** POIDS_CLASSEMENT : « attente,aBord,marche » (ex. 1.5,1,1.5), ou vide pour les poids fixes. */
export function lirePoidsClassement(
  v: unknown,
): { attente: number; aBord: number; marche: number } | null {
  if (v === undefined || v === '') return null;
  const n = String(v).split(',').map(Number);
  if (n.length !== 3 || n.some((x) => !Number.isFinite(x) || x < 0)) {
    throw new Error(`POIDS_CLASSEMENT invalide : ${String(v)} (trois nombres positifs)`);
  }
  return { attente: n[0], aBord: n[1], marche: n[2] };
}

function entierPositif(env: Record<string, unknown>, cle: string, defaut: number): number {
  const v = Number(env[cle] ?? defaut);
  if (!Number.isInteger(v) || v <= 0) {
    throw new Error(`${cle} invalide : ${String(env[cle])}`);
  }
  return v;
}

/**
 * Contrôle les variables d'environnement au démarrage : l'API refuse de démarrer
 * avec une configuration incomplète plutôt que d'échouer à la première requête.
 */
export function validerEnvironnement(env: Record<string, unknown>): Record<string, unknown> {
  const manquantes = ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'RABAT_BBOX'].filter(
    (cle) => typeof env[cle] !== 'string' || (env[cle] as string).length === 0,
  );
  if (manquantes.length > 0) {
    throw new Error(`Variables d'environnement manquantes : ${manquantes.join(', ')}`);
  }
  entierPositif(env, 'PORT', 3000);
  entierPositif(env, 'JWT_ACCES_DUREE_S', 900);
  entierPositif(env, 'JWT_REFRESH_DUREE_S', 2_592_000);
  lireBbox(env.RABAT_BBOX as string);
  lireOriginesCors(env.CORS_ORIGINES);
  lireTrustProxy(env.TRUST_PROXY);
  lireIdentifiantsFirebase(env.FIREBASE_IDENTIFIANTS);
  lireAdaptateurSms(env.SMS_ADAPTATEUR);
  lireClassement(env.CLASSEMENT);
  lirePoidsClassement(env.POIDS_CLASSEMENT);
  // HS256 : un secret court se casse par force brute hors ligne à partir d'un seul jeton.
  if ((env.JWT_SECRET as string).length < 32) {
    throw new Error('JWT_SECRET trop court : 32 caractères minimum');
  }
  return env;
}

export default (): Configuration => ({
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL as string,
  redisUrl: process.env.REDIS_URL as string,
  jwtSecret: process.env.JWT_SECRET as string,
  jwtAccesDureeS: Number(process.env.JWT_ACCES_DUREE_S ?? 900),
  jwtRefreshDureeS: Number(process.env.JWT_REFRESH_DUREE_S ?? 2_592_000),
  rabatBbox: lireBbox(process.env.RABAT_BBOX),
  osrmUrl: process.env.OSRM_URL ? process.env.OSRM_URL.replace(/\/+$/, '') : null,
  corsOrigines: lireOriginesCors(process.env.CORS_ORIGINES),
  trustProxy: lireTrustProxy(process.env.TRUST_PROXY),
  firebaseIdentifiants: process.env.FIREBASE_IDENTIFIANTS?.trim() || null,
  smsAdaptateur: lireAdaptateurSms(process.env.SMS_ADAPTATEUR),
  classement: lireClassement(process.env.CLASSEMENT),
  poidsClassement: lirePoidsClassement(process.env.POIDS_CLASSEMENT),
});
