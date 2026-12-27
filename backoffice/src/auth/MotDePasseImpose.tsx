import { FormulaireMotDePasse } from '../commun/FormulaireMotDePasse';
import { telephoneLisible } from '../commun/format';
import { Icone } from '../commun/Icone';
import { CadreConnexion } from './CadreConnexion';
import { useSession } from './session';

/**
 * P5 (6-B), EF-51 : un compte qui se connecte avec un mot de passe temporaire ne voit que cet
 * écran tant qu'il ne l'a pas remplacé (l'API refuse le reste : 403 MOT_DE_PASSE_A_CHANGER).
 * Le mot de passe temporaire sert de « mot de passe actuel ».
 */
export function PageMotDePasseImpose() {
  const { utilisateur, deconnecter } = useSession();
  return (
    <CadreConnexion>
      <FormulaireMotDePasse>
        <h1>Nouveau mot de passe</h1>
        <p className="aide">
          Le compte {telephoneLisible(utilisateur?.telephone ?? null)} utilise un mot de passe
          temporaire. Choisissez votre propre mot de passe pour continuer.
        </p>
      </FormulaireMotDePasse>
      <button type="button" className="discret" onClick={() => void deconnecter()}>
        <Icone nom="deconnexion" />
        Se déconnecter
      </button>
    </CadreConnexion>
  );
}
