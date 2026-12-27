import type { ComponentProps } from 'react';

/**
 * Tableau dans un cadre qui défile seul quand il est trop large : la page, elle, ne défile
 * jamais en largeur. Sous 640 px, chaque ligne devient une carte ; l'attribut data-libelle d'une
 * cellule y remplace l'en-tête de sa colonne.
 */
export function Tableau({ children, className, ...reste }: ComponentProps<'table'>) {
  return (
    <div className={`tableau${className ? ` ${className}` : ''}`}>
      <table {...reste}>{children}</table>
    </div>
  );
}
