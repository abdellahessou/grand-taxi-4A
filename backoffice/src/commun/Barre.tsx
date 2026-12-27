/**
 * Barre horizontale décorative à côté d'un nombre déjà écrit : [part] entre 0 et 1. La valeur
 * n'est donc jamais donnée par la longueur seule.
 */
export function Barre({ part, ton = 'bleu' }: { part: number; ton?: 'bleu' | 'jaune' | 'ambre' | 'rouge' }) {
  const largeur = Math.min(1, Math.max(0, part)) * 100;
  return (
    <span className={`barre ${ton}`} aria-hidden="true">
      <span style={{ width: `${largeur}%` }} />
    </span>
  );
}
