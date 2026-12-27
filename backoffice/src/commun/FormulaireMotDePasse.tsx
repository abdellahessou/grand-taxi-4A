import { useState, type FormEvent, type ReactNode } from 'react';
import { useSession } from '../auth/session';
import { ErreurAction } from './Etat';

/** D9 a (6-A) : mêmes bornes que l'API (MDP_LONGUEUR_MIN, MDP_LONGUEUR_MAX). */
export const MDP_MIN = 8;
export const MDP_MAX = 128;

/**
 * 6-B : changement du mot de passe (ancien, nouveau, confirmation), partagé par la page profil
 * et l'écran imposé (P5). La confirmation et la longueur sont vérifiées ici pour éviter un
 * aller-retour ; les autres règles (différent du téléphone et de l'ancien) restent à l'API,
 * dont le message s'affiche tel quel. [children] : le titre, différent sur les deux écrans.
 */
export function FormulaireMotDePasse({
  onSucces,
  children,
}: {
  onSucces?: () => void;
  children: ReactNode;
}) {
  const { changerMotDePasse } = useSession();
  const [ancien, setAncien] = useState('');
  const [nouveau, setNouveau] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [erreur, setErreur] = useState<Error | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const differents = confirmation !== '' && confirmation !== nouveau;
  const tropCourt = nouveau !== '' && nouveau.length < MDP_MIN;
  const valide = ancien !== '' && nouveau.length >= MDP_MIN && nouveau === confirmation;

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    if (!valide) return;
    setErreur(null);
    setEnvoi(true);
    try {
      await changerMotDePasse(ancien, nouveau);
      setAncien('');
      setNouveau('');
      setConfirmation('');
      onSucces?.();
    } catch (err) {
      setErreur(err as Error);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form className="empile" onSubmit={envoyer} aria-label="Changer le mot de passe">
      <div>
        {children}
        <p className="aide">
          {MDP_MIN} caractères au minimum, différent de votre numéro de téléphone et de l'ancien mot
          de passe.
        </p>
      </div>
      <label>
        Mot de passe actuel
        <input
          type="password"
          autoComplete="current-password"
          value={ancien}
          maxLength={MDP_MAX}
          onChange={(e) => setAncien(e.target.value)}
        />
      </label>
      <div>
        <label>
          Nouveau mot de passe
          <input
            type="password"
            autoComplete="new-password"
            value={nouveau}
            maxLength={MDP_MAX}
            aria-invalid={tropCourt}
            aria-describedby={tropCourt ? 'mdp-court' : undefined}
            onChange={(e) => setNouveau(e.target.value)}
          />
        </label>
        {tropCourt && (
          <p id="mdp-court" className="erreur">
            Au moins {MDP_MIN} caractères
          </p>
        )}
      </div>
      <div>
        <label>
          Confirmation
          <input
            type="password"
            autoComplete="new-password"
            value={confirmation}
            maxLength={MDP_MAX}
            aria-invalid={differents}
            aria-describedby={differents ? 'mdp-differents' : undefined}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        </label>
        {differents && (
          <p id="mdp-differents" className="erreur">
            La confirmation ne correspond pas
          </p>
        )}
      </div>
      <ErreurAction erreur={erreur} />
      <button type="submit" disabled={!valide || envoi}>
        Enregistrer
      </button>
    </form>
  );
}
