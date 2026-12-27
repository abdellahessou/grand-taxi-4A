import { useState, type FormEvent } from 'react';
import { ErreurApi } from '../api/client';
import { CadreConnexion } from './CadreConnexion';
import { useSession } from './session';

/** Connexion au back-office (téléphone et mot de passe, comme dans les apps). */
export function PageConnexion() {
  const { connecter } = useSession();
  const [telephone, setTelephone] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      await connecter(telephone.trim(), motDePasse);
    } catch (err) {
      setErreur(err instanceof ErreurApi ? err.message : 'Connexion impossible');
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <CadreConnexion>
      <form className="empile" onSubmit={soumettre} aria-labelledby="titre-connexion">
        <div>
          <h1 id="titre-connexion">Connexion</h1>
          <p className="aide">Espace réservé à l'administration et au support.</p>
        </div>
        <label>
          Téléphone
          <input
            type="tel"
            value={telephone}
            onChange={(e) => setTelephone(e.target.value)}
            autoComplete="username"
            placeholder="+212 6…"
            required
          />
        </label>
        <label>
          Mot de passe
          <input
            type="password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {erreur && (
          <p role="alert" className="erreur">
            {erreur}
          </p>
        )}
        <button type="submit" disabled={envoi}>
          {envoi ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </CadreConnexion>
  );
}
