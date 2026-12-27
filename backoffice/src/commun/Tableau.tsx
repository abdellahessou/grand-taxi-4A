import type { ComponentProps, ReactNode } from 'react';

/**
 * Tableau dans un cadre qui défile seul quand il est trop large : la page, elle, ne défile
 * jamais en largeur, et la colonne des boutons (td.actions) reste collée au bord droit. Quand le
 * tableau a moins de 600 px (téléphone, ou page étroite à côté du menu), chaque ligne devient une
 * carte ; l'attribut data-libelle d'une cellule y remplace l'en-tête de sa colonne.
 */
export function Tableau({
  children,
  className,
  titre,
  texte,
  pied,
  ...reste
}: ComponentProps<'table'> & { titre?: string; texte?: ReactNode; pied?: ReactNode }) {
  return (
    <div className={`tableau${className ? ` ${className}` : ''}`}>
      <div className="cadre-tableau">
        {titre && (
          <div className="haut">
            <h2>{titre}</h2>
            {texte && <p>{texte}</p>}
          </div>
        )}
        <div className="defile">
          <table {...reste}>{children}</table>
        </div>
        {pied && <p className="pied">{pied}</p>}
      </div>
    </div>
  );
}
