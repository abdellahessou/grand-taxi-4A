import type { ReactNode } from 'react';
import { Icone } from './Icone';

/** Ce que <Etat> lit d'une requête react-query. */
export interface Requete {
  isPending: boolean;
  isFetching: boolean;
  error: Error | null;
  refetch: () => unknown;
}

/** Chargement : barres grises à l'écran, texte pour un lecteur d'écran. */
export function Chargement({ texte = 'Chargement…' }: { texte?: string }) {
  return (
    <div className="chargement">
      <p className="hors-ecran">{texte}</p>
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

/** Liste vide : ce n'est pas une erreur, l'écran le dit clairement. */
export function Vide({ titre, children }: { titre: string; children?: ReactNode }) {
  return (
    <div className="vide">
      <Icone nom="valide" taille={26} />
      <strong>{titre}</strong>
      {children && <span>{children}</span>}
    </div>
  );
}

/** Erreur de chargement, avec le message reçu et « Réessayer ». */
export function Echec({ message, reessayer }: { message: string; reessayer: () => void }) {
  return (
    <div role="alert" className="echec">
      <Icone nom="alerte" taille={26} />
      <strong>{message}</strong>
      <button type="button" className="secondaire" onClick={reessayer}>
        Réessayer
      </button>
    </div>
  );
}

/** EF-62 : chargement, erreur avec « Réessayer », ou contenu d'une requête react-query. */
export function Etat({ requete, children }: { requete: Requete; children: ReactNode }) {
  // Après « Réessayer », isPending reste faux et l'erreur est encore là : isFetching le dit.
  if (requete.isPending || (requete.error && requete.isFetching)) return <Chargement />;
  if (requete.error)
    return <Echec message={requete.error.message} reessayer={() => void requete.refetch()} />;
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
