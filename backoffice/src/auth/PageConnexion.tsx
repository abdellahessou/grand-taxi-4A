import { useState, type FormEvent } from 'react';
import { ErreurApi } from '../api/client';
import logo from '../assets/taxikbir-logo.svg';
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
    <main className="connexion">
      <form onSubmit={soumettre} aria-labelledby="titre-connexion">
        {/* Le titre dit déjà le nom : image décorative pour un lecteur d'écran. */}
        <img className="logo" src={logo} alt="" />
        <h1 id="titre-connexion">TaxiKbir · Back-office</h1>
        <p className="discret">Réservé à l'administration et au support.</p>
        <label>
          Téléphone
          <input
            value={telephone}
            onChange={(e) => setTelephone(e.target.value)}
            autoComplete="username"
            inputMode="tel"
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
    </main>
  );
}
