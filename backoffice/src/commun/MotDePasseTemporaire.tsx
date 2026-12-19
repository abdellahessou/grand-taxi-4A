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
  return (
    <div className="carte mdp-temporaire" role="status" aria-label="Mot de passe temporaire">
      <p>
        Mot de passe temporaire de <strong>{pour}</strong> :
      </p>
      <p className="mdp">
        <code>{motDePasse}</code>
      </p>
      <p className="discret">
        Valable jusqu'au {dateHeure(expireLe)}. Il a aussi été envoyé par SMS. Il ne sera plus
        affiché après fermeture ; le chauffeur devra le changer à sa première connexion.
      </p>
      <button type="button" onClick={onFermer}>
        J'ai transmis le mot de passe
      </button>
    </div>
  );
}
