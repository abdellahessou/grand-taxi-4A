import { useEffect, useRef } from 'react';
import { dateHeure } from './format';

/**
 * D5 a : le mot de passe temporaire n'est montré qu'une fois, ici, juste après sa génération.
 * Il n'est pas stocké en clair : s'il est perdu, le support en génère un autre (EF-59).
 */
export function MotDePasseTemporaire({
  pour,
  motDePasse,
  expireLe,
  onFermer,
}: {
  pour: string;
  motDePasse: string;
  expireLe: string;
  onFermer: () => void;
}) {
  // Demandé depuis le bas d'une longue liste, il doit se voir sans chercher.
  const cadre = useRef<HTMLDivElement>(null);
  useEffect(() => cadre.current?.scrollIntoView?.({ block: 'center' }), []);
  return (
    <div ref={cadre} className="carte mdp-temporaire" role="status" aria-label="Mot de passe temporaire">
      <p>
        Mot de passe temporaire de <strong>{pour}</strong> :
      </p>
      <p className="mdp">
        <code>{motDePasse}</code>
      </p>
      <p className="discret">
        Valable jusqu'au {dateHeure(expireLe)}. Il a aussi été envoyé par SMS. Il ne sera plus
        affiché après fermeture ; la personne devra le changer à sa
        première connexion.
      </p>
      <button type="button" onClick={onFermer}>
        J'ai transmis le mot de passe
      </button>
    </div>
  );
}
