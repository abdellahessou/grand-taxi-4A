import type { ReactNode } from 'react';

/** Ce que <Etat> lit d'une requête react-query. */
export interface Requete {
  isPending: boolean;
  isFetching: boolean;
  error: Error | null;
  refetch: () => unknown;
}

/** EF-62 : chargement, erreur avec « Réessayer », ou contenu d'une requête react-query. */
export function Etat({ requete, children }: { requete: Requete; children: ReactNode }) {
  // Après « Réessayer », isPending reste faux et l'erreur est encore là : isFetching le dit.
  if (requete.isPending || (requete.error && requete.isFetching))
    return <p className="discret">Chargement…</p>;
  if (requete.error)
    return (
      <div role="alert" className="erreur">
        <p>{requete.error.message}</p>
        <button type="button" onClick={() => void requete.refetch()}>
          Réessayer
        </button>
      </div>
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
