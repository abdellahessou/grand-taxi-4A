import { EstFerie, heureDe, Observation, Prevoir, typeJour } from './creneaux';

/*
 * EF-45 (6-E) : les deux prévisions simples auxquelles le modèle est comparé. Un modèle qui ne
 * fait pas mieux qu'une moyenne ne vaut pas sa complexité.
 */

function moyennes(observations: Observation[], cle: (ligneId: string, t: number) => string) {
  const m = new Map<string, { somme: number; n: number }>();
  for (const o of observations) {
    const k = cle(o.ligneId, o.debutMs);
    const c = m.get(k) ?? { somme: 0, n: 0 };
    c.somme += o.demandes;
    c.n++;
    m.set(k, c);
  }
  return (ligneId: string, t: number) => {
    const c = m.get(cle(ligneId, t));
    return c ? c.somme / c.n : null;
  };
}

/** Repli si la case n'a jamais été observée (historique trop court) : moyenne ligne et heure. */
function avecRepli(observations: Observation[], cle: (ligneId: string, t: number) => string) {
  const principale = moyennes(observations, cle);
  const repli = moyennes(observations, (l, t) => `${l} ${heureDe(t)}`);
  return ({ ligneId, debutMs }: { ligneId: string; debutMs: number }) =>
    principale(ligneId, debutMs) ?? repli(ligneId, debutMs) ?? 0;
}

/** Référence 1 : moyenne par ligne, jour de la semaine et heure. Elle ignore les jours fériés. */
export function referenceJourSemaine(observations: Observation[]): Prevoir {
  return avecRepli(observations, (l, t) => `${l} ${new Date(t).getUTCDay()} ${heureDe(t)}`);
}

/** Référence 2 : moyenne par ligne, type de jour (ouvré, samedi, dimanche ou férié) et heure. */
export function referenceTypeJour(observations: Observation[], estFerie: EstFerie): Prevoir {
  return avecRepli(observations, (l, t) => `${l} ${typeJour(t, estFerie)} ${heureDe(t)}`);
}
