import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { ErreurAction } from './Etat';

/**
 * Fenêtre de confirmation d'une action risquée (suspendre, désactiver, supprimer). L'élément
 * <dialog> natif bloque le reste de la page, garde le focus et le rend au bouton d'origine : pas
 * de bibliothèque. Le focus arrive sur « Annuler », pour qu'un appui sur Entrée ne confirme rien.
 */
export function Confirmation({
  titre,
  texte,
  action,
  bloquee = false,
  enCours = false,
  erreur = null,
  children,
  surConfirmer,
  surFermer,
}: {
  titre: string;
  texte: string;
  /** Libellé du bouton rouge, par exemple « Suspendre le compte ». */
  action: string;
  /** Vrai tant qu'une saisie demandée dans la fenêtre n'est pas correcte. */
  bloquee?: boolean;
  enCours?: boolean;
  erreur?: Error | null;
  children?: ReactNode;
  surConfirmer: () => void;
  surFermer: () => void;
}) {
  const id = useId();
  const fenetre = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const f = fenetre.current!;
    f.showModal();
    return () => f.close();
  }, []);

  return (
    <dialog
      ref={fenetre}
      className="confirmation"
      aria-labelledby={`${id}-titre`}
      aria-describedby={`${id}-texte`}
      onCancel={(e) => {
        // Échap : c'est React qui retire la fenêtre, sauf pendant l'envoi.
        e.preventDefault();
        if (!enCours) surFermer();
      }}
    >
      <h2 id={`${id}-titre`}>{titre}</h2>
      <p id={`${id}-texte`}>{texte}</p>
      {children}
      <ErreurAction erreur={erreur} />
      <div className="actions">
        <button type="button" className="secondaire" disabled={enCours} onClick={surFermer}>
          Annuler
        </button>
        <button type="button" className="danger plein" disabled={enCours || bloquee} onClick={surConfirmer}>
          {action}
        </button>
      </div>
    </dialog>
  );
}
