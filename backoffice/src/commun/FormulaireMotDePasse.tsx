import { useState, type FormEvent } from 'react';
import { useSession } from '../auth/session';
import { ErreurAction } from './Etat';

/** D9 a (6-A) : mêmes bornes que l'API (MDP_LONGUEUR_MIN, MDP_LONGUEUR_MAX). */
export const MDP_MIN = 8;
export const MDP_MAX = 128;

/**
 * 6-B : changement du mot de passe (ancien, nouveau, confirmation), partagé par la page profil
 * et l'écran imposé (P5). La confirmation et la longueur sont vérifiées ici pour éviter un
 * aller-retour ; les autres règles (différent du téléphone et de l'ancien) restent à l'API,
 * dont le message s'affiche tel quel.
 */
export function FormulaireMotDePasse({ onSucces }: { onSucces?: () => void }) {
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
    <form className="formulaire" onSubmit={envoyer} aria-label="Changer le mot de passe">
      <fieldset>
        <legend>Changer le mot de passe</legend>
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
        <label>
          Nouveau mot de passe
          <input
            type="password"
            autoComplete="new-password"
            value={nouveau}
            maxLength={MDP_MAX}
            aria-invalid={tropCourt}
            onChange={(e) => setNouveau(e.target.value)}
          />
        </label>
        <label>
          Confirmation
          <input
            type="password"
            autoComplete="new-password"
            value={confirmation}
            maxLength={MDP_MAX}
            aria-invalid={differents}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        </label>
        <p className="discret">
          {MDP_MIN} caractères au moins, différent de votre numéro de téléphone et de l'ancien mot de passe.
        </p>
        {tropCourt && <p className="erreur">Au moins {MDP_MIN} caractères</p>}
        {differents && <p className="erreur">La confirmation ne correspond pas</p>}
        <button type="submit" disabled={!valide || envoi}>
          Enregistrer
        </button>
      </fieldset>
      <ErreurAction erreur={erreur} />
    </form>
  );
}
