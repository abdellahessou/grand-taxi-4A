import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.module';
import { HEURE_MS, JOUR_MS, Observation, Prevoir } from '../prevision/creneaux';
import { Erreurs, erreurs, Previsions } from '../prevision/evaluation';
import { lireHistorique, PREFIXE_HISTORIQUE } from '../prevision/historique';
import {
  VERSION_MODELE,
  VERSION_REFERENCE_JOUR,
  VERSION_REFERENCE_TYPE,
} from '../prevision/versions';

const SEMAINE_MS = 7 * JOUR_MS;

/**
 * AUCUNE : rien en base. PERIMEE : les prévisions n'encadrent plus la fin de l'historique (il a
 * été régénéré ou supprimé après elles) ; une MAE calculée dessus serait fausse.
 */
export type PrevisionDemande =
  | { etat: 'AUCUNE' | 'PERIMEE' }
  | {
      etat: 'PRETE';
      lignes: { id: string; nom: string }[];
      mae: { global: Erreurs; parLigne: ({ ligneId: string } & Erreurs)[] };
      /** Semaine de test : le modèle ne l'a pas apprise, la demande réelle est connue. */
      test: {
        du: string;
        au: string;
        creneaux: { ligneId: string; debut: string; reelles: number; prevues: number }[];
      };
      /** 7 jours suivants : aucune demande réelle, le champ n'existe donc pas. */
      suivante: {
        du: string;
        au: string;
        creneaux: { ligneId: string; debut: string; prevues: number }[];
      };
    };

const jour = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const cle = (version: string, ligneId: string, debutMs: number) =>
  `${version} ${ligneId} ${debutMs}`;

/**
 * EF-45 (6-E) : prévision écrite par `npm run prevision`, comparée à la demande de l'historique
 * simulé. Les autres réservations de la base (démo, tests à la main) ne comptent pas : le modèle
 * ne les prévoit pas. Les MAE sont recalculées ici depuis la base, avec les fonctions du script.
 */
@Injectable()
export class PrevisionService {
  constructor(private readonly db: DatabaseService) {}

  async demande(): Promise<PrevisionDemande> {
    const p = await this.db.query<{ version: string; ligneId: string; debut: Date; n: number }>(
      `SELECT version_modele AS version, ligne_id AS "ligneId", creneau_debut AS debut,
              demandes_prevues::float AS n
         FROM prevision_demande WHERE version_modele = ANY($1)
        ORDER BY creneau_debut`,
      [[VERSION_MODELE, VERSION_REFERENCE_JOUR, VERSION_REFERENCE_TYPE]],
    );
    if (p.rows.length === 0) return { etat: 'AUCUNE' };
    const h = await this.db.transaction((c) => lireHistorique(c, PREFIXE_HISTORIQUE));
    if (!h) return { etat: 'PERIMEE' };

    const debutTestMs = h.finMs - SEMAINE_MS;
    const finMs = h.finMs + SEMAINE_MS;
    const test = h.observations.filter((o) => o.debutMs >= debutTestMs);
    const prevues = new Map(p.rows.map((x) => [cle(x.version, x.ligneId, x.debut.getTime()), x.n]));
    const lire =
      (version: string): Prevoir =>
      (c) =>
        prevues.get(cle(version, c.ligneId, c.debutMs)) ?? NaN;
    const previsions: Previsions = {
      modele: lire(VERSION_MODELE),
      referenceJour: lire(VERSION_REFERENCE_JOUR),
      referenceType: lire(VERSION_REFERENCE_TYPE),
    };
    const debuts = p.rows.map((x) => x.debut.getTime());
    const complet = test.every((o) =>
      Object.values(previsions).every((f: Prevoir) => Number.isFinite(f(o))),
    );
    // La dernière heure prévue est 23 h du septième jour suivant l'historique.
    if (!complet || debuts[0] !== debutTestMs || debuts.at(-1) !== finMs - HEURE_MS) {
      return { etat: 'PERIMEE' };
    }

    const deLigne = (id: string): Observation[] => test.filter((o) => o.ligneId === id);
    return {
      etat: 'PRETE',
      lignes: h.lignes,
      mae: {
        global: erreurs(test, previsions),
        parLigne: h.lignes.map((l) => ({ ligneId: l.id, ...erreurs(deLigne(l.id), previsions) })),
      },
      test: {
        du: jour(debutTestMs),
        au: jour(h.finMs - 1),
        creneaux: test.map((o) => ({
          ligneId: o.ligneId,
          debut: new Date(o.debutMs).toISOString(),
          reelles: o.demandes,
          prevues: previsions.modele(o),
        })),
      },
      suivante: {
        du: jour(h.finMs),
        au: jour(finMs - 1),
        creneaux: p.rows
          .filter((x) => x.version === VERSION_MODELE && x.debut.getTime() >= h.finMs)
          .map((x) => ({ ligneId: x.ligneId, debut: x.debut.toISOString(), prevues: x.n })),
      },
    };
  }
}
