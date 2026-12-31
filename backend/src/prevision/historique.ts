import type { Pool, PoolClient } from 'pg';
import { completer, creneauxEntre, HEURE_MS, JOUR_MS, Observation } from './creneaux';

/** Tous les comptes du simulateur : historique, flotte en direct et démo. */
export const PREFIXE_SIMULATEUR = '+21269991';

/**
 * Mode historique du simulateur (EF-48) : préfixe à part, pour qu'un lancement du mode direct
 * n'efface pas l'historique généré pour le module IA. Recréé à chaque génération.
 */
export const PREFIXE_HISTORIQUE = '+212699911';

export interface Historique {
  lignes: { id: string; nom: string }[];
  /** Tous les créneaux servis de l'historique, y compris ceux sans demande. */
  observations: Observation[];
  /** Minuit qui suit le dernier jour complet. */
  finMs: number;
}

/**
 * EF-45 (6-E) : demandes par ligne et par heure des seuls comptes de l'historique généré, reconnus
 * à leur préfixe de téléphone. Une demande compte quelle que soit son issue : une demande refusée
 * ou expirée est un client qui voulait un taxi. Une réservation née d'une proposition du chauffeur
 * (EF-89) n'est pas comptée : elle dépend du chauffeur qui l'a proposée, pas seulement de la demande.
 *
 * Les bornes viennent des services des taxis, pas de la première et de la dernière demande : une
 * heure sans demande est un vrai zéro si un taxi était en service. Le premier service ouvre à
 * 05 h : 00 h du premier jour n'a pas été généré et n'est pas compté. Le dernier service finit à
 * 01 h le lendemain du dernier jour ; cette heure isolée est écartée, pour s'arrêter à un jour
 * complet. Renvoie null s'il n'y a pas d'historique.
 */
export async function lireHistorique(
  db: Pool | PoolClient,
  prefixe: string,
): Promise<Historique | null> {
  const s = await db.query<{ id: string; nom: string; debut: Date; fin: Date }>(
    `SELECT l.id, l.nom, min(s.debut) AS debut, max(s.fin) AS fin
       FROM service_taxi s
       JOIN chauffeur ch ON ch.id = s.chauffeur_id
       JOIN utilisateur u ON u.id = ch.utilisateur_id
       JOIN ligne l ON l.id = s.ligne_id
      WHERE u.telephone LIKE $1 AND s.fin IS NOT NULL
      GROUP BY l.id ORDER BY l.nom`,
    [`${prefixe}%`],
  );
  if (s.rows.length === 0) return null;
  const debut = Math.min(...s.rows.map((r) => r.debut.getTime()));
  const debutMs = Math.ceil(debut / HEURE_MS) * HEURE_MS;
  const finMs = Math.floor(Math.max(...s.rows.map((r) => r.fin.getTime())) / JOUR_MS) * JOUR_MS;
  const c = await db.query<{ ligne_id: string; creneau: Date; n: number }>(
    `SELECT s.ligne_id, date_trunc('hour', r.demandee_le, 'UTC') AS creneau, count(*)::int AS n
       FROM reservation r
       JOIN service_taxi s ON s.id = r.service_id
       JOIN utilisateur u ON u.id = r.client_id
      WHERE u.telephone LIKE $1
        AND NOT EXISTS (SELECT 1 FROM proposition p WHERE p.reservation_id = r.id)
      GROUP BY 1, 2`,
    [`${prefixe}%`],
  );
  const lignes = s.rows.map(({ id, nom }) => ({ id, nom }));
  const observations = completer(
    creneauxEntre(
      lignes.map((l) => l.id),
      debutMs,
      finMs,
    ),
    c.rows.map((r) => ({ ligneId: r.ligne_id, debutMs: r.creneau.getTime(), demandes: r.n })),
  );
  return observations.length === 0 ? null : { lignes, observations, finMs };
}
