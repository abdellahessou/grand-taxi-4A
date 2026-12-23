import { EstFerie, heureDe, Observation, Prevoir, separer } from './creneaux';
import { ajusterPoisson } from './modele-poisson';
import { referenceJourSemaine, referenceTypeJour } from './references';

/** Erreur absolue moyenne, en demandes par créneau d'une heure. */
export function mae(observations: Observation[], prevoir: Prevoir): number {
  if (observations.length === 0) throw new Error('Aucun créneau à évaluer');
  return (
    observations.reduce((s, o) => s + Math.abs(o.demandes - prevoir(o)), 0) / observations.length
  );
}

export interface Erreurs {
  modele: number;
  referenceJour: number;
  referenceType: number;
}

export interface Previsions {
  modele: Prevoir;
  referenceJour: Prevoir;
  referenceType: Prevoir;
}

/** Entraîne le modèle et les deux références sur les mêmes observations. */
export function entrainer(apprentissage: Observation[], estFerie: EstFerie): Previsions {
  return {
    modele: ajusterPoisson(apprentissage, estFerie).prevoir,
    referenceJour: referenceJourSemaine(apprentissage),
    referenceType: referenceTypeJour(apprentissage, estFerie),
  };
}

export const erreurs = (test: Observation[], p: Previsions): Erreurs => ({
  modele: mae(test, p.modele),
  referenceJour: mae(test, p.referenceJour),
  referenceType: mae(test, p.referenceType),
});

export interface Evaluation {
  apprentissage: Observation[];
  test: Observation[];
  previsions: Previsions;
  global: Erreurs;
  parLigne: Map<string, Erreurs>;
  parHeure: Map<number, Erreurs>;
}

function parGroupe<K>(test: Observation[], cle: (o: Observation) => K, p: Previsions) {
  const groupes = new Map<K, Observation[]>();
  for (const o of test) groupes.set(cle(o), [...(groupes.get(cle(o)) ?? []), o]);
  return new Map([...groupes].map(([k, obs]) => [k, erreurs(obs, p)]));
}

/** Apprend avant debutTestMs, puis mesure sur [debutTestMs, finTestMs[ : jamais l'inverse. */
export function evaluer(
  observations: Observation[],
  debutTestMs: number,
  finTestMs: number,
  estFerie: EstFerie,
): Evaluation {
  const { apprentissage, test } = separer(observations, debutTestMs, finTestMs);
  const previsions = entrainer(apprentissage, estFerie);
  return {
    apprentissage,
    test,
    previsions,
    global: erreurs(test, previsions),
    parLigne: parGroupe(test, (o) => o.ligneId, previsions),
    parHeure: parGroupe(test, (o) => heureDe(o.debutMs), previsions),
  };
}
