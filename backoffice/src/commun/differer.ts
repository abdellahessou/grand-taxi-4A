import { useEffect, useState } from 'react';

/** Pause de frappe avant d'interroger l'API. */
export const PAUSE_MS = 300;

/**
 * Valeur d'un champ, retardée jusqu'à la fin de la frappe : une recherche ne part pas à chaque
 * lettre. Une réponse en retard ne remplace pas la bonne : react-query range chaque réponse sous
 * les filtres qui l'ont demandée, et l'écran ne lit que celle des filtres affichés.
 */
export function useDiffere<T>(valeur: T, pause = PAUSE_MS): T {
  const [retardee, setRetardee] = useState(valeur);
  useEffect(() => {
    const t = setTimeout(() => setRetardee(valeur), pause);
    return () => clearTimeout(t);
  }, [valeur, pause]);
  return retardee;
}
