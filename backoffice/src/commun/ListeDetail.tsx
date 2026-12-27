import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icone } from './Icone';

export interface Groupe<T> {
  cle: string;
  /** Haut du groupe, par exemple la ville et le nombre de lignes. */
  entete?: ReactNode;
  elements: T[];
}

/**
 * Liste à gauche, détail à droite. Tant que rien n'est choisi, le détail montre le premier
 * élément. Quand la place manque (moins de 700 px), la liste occupe toute la largeur : le détail
 * s'ouvre après un appui, avec un bouton de retour. Le focus suit : bouton de retour à
 * l'ouverture, élément choisi au retour. Un élément qui quitte la liste (dossier traité, filtre
 * changé) ramène à la liste.
 */
export function ListeDetail<T>({
  libelle,
  groupes,
  cle,
  ligne,
  nomDetail,
  detail,
  pied,
}: {
  libelle: string;
  groupes: Groupe<T>[];
  cle: (e: T) => string;
  ligne: (e: T) => ReactNode;
  /** Nom du détail pour un lecteur d'écran. */
  nomDetail: (e: T) => string;
  detail: (e: T) => ReactNode;
  pied?: ReactNode;
}) {
  const [choisi, setChoisi] = useState<string | null>(null);
  /** Le détail remplace la liste (écran étroit) ; sans effet quand les deux sont côte à côte. */
  const [ouvert, setOuvert] = useState(false);
  const retour = useRef<HTMLButtonElement>(null);
  const dernier = useRef<HTMLButtonElement>(null);
  const precedente = useRef<string>(undefined);
  const elements = groupes.flatMap((g) => g.elements);
  const explicite = elements.find((e) => cle(e) === choisi);
  const affiche = explicite ?? elements[0];

  useEffect(() => {
    // Le bouton de retour n'est visible (offsetParent) que si le détail a remplacé la liste.
    if (ouvert && retour.current?.offsetParent) {
      retour.current.focus();
      retour.current.scrollIntoView({ block: 'center' });
    }
  }, [ouvert]);

  // L'élément affiché a quitté la liste avec le bouton qui avait le focus : on le rend à la liste.
  const cleAffichee = affiche && cle(affiche);
  useEffect(() => {
    if (precedente.current && cleAffichee && document.activeElement === document.body) {
      dernier.current?.focus();
    }
    precedente.current = cleAffichee;
  }, [cleAffichee]);

  function revenir() {
    setOuvert(false);
    // La liste est de nouveau affichée après le rendu.
    requestAnimationFrame(() => dernier.current?.focus());
  }

  return (
    <div className="liste-detail">
      <div className="colonnes" data-vue={ouvert && explicite ? 'detail' : 'liste'}>
        <div className="liste" role="group" aria-label={libelle}>
          {groupes.map((g) => (
            <section key={g.cle}>
              {g.entete && <header>{g.entete}</header>}
              {g.elements.map((e) => {
                const courant = affiche !== undefined && cle(e) === cle(affiche);
                return (
                  <button
                    key={cle(e)}
                    ref={courant ? dernier : undefined}
                    type="button"
                    aria-pressed={courant}
                    onClick={() => {
                      setChoisi(cle(e));
                      setOuvert(true);
                    }}
                  >
                    {ligne(e)}
                  </button>
                );
              })}
            </section>
          ))}
          {pied && <p className="pied">{pied}</p>}
        </div>
        {affiche !== undefined && (
          <section className="panneau" aria-label={nomDetail(affiche)}>
            <button ref={retour} type="button" className="secondaire retour" onClick={revenir}>
              <Icone nom="retour" />
              Retour à la liste
            </button>
            {/* La clé remet à zéro les saisies quand on passe à un autre élément. */}
            <div key={cle(affiche)}>{detail(affiche)}</div>
          </section>
        )}
      </div>
    </div>
  );
}
