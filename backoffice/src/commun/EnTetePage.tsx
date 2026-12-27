import type { ReactNode } from 'react';

/** Haut d'une page : titre, phrase d'explication et actions à droite. */
export function EnTetePage({
  titre,
  children,
  actions,
}: {
  titre: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="entete-page">
      <div>
        <h1>{titre}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}
