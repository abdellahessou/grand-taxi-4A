import type { ReactNode } from 'react';

/** Chargement, erreur ou contenu d'une requête react-query. */
export function Etat({
  chargement,
  erreur,
  children,
}: {
  chargement: boolean;
  erreur: Error | null;
  children: ReactNode;
}) {
  if (chargement) return <p className="discret">Chargement…</p>;
  if (erreur)
    return (
      <p role="alert" className="erreur">
        {erreur.message}
      </p>
    );
  return <>{children}</>;
}

/** Message d'erreur d'une action (mutation), sous le tableau. */
export function ErreurAction({ erreur }: { erreur: Error | null }) {
  if (!erreur) return null;
  return (
    <p role="alert" className="erreur">
      {erreur.message}
    </p>
  );
}
