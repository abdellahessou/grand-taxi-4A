import { NavLink, Outlet } from 'react-router';
import logo from '../assets/taxikbir-logo-fond-sombre.svg';
import { useSession } from '../auth/session';
import { menuPour } from './menu';

/** Barre latérale sobre (D11 a) et contenu de la page. */
export function Cadre() {
  const { utilisateur, deconnecter } = useSession();
  if (!utilisateur) return null;
  return (
    <div className="cadre">
      <nav aria-label="Menu principal">
        <p className="marque">
          <img src={logo} alt="TaxiKbir" />
        </p>
        <ul>
          {menuPour(utilisateur.role).map((e) => (
            <li key={e.chemin}>
              <NavLink to={e.chemin}>{e.libelle}</NavLink>
            </li>
          ))}
        </ul>
        <div className="compte">
          <span>{utilisateur.role === 'ADMIN' ? 'Administrateur' : 'Support'}</span>
          <span className="discret">{utilisateur.telephone}</span>
          <button type="button" className="lien" onClick={() => void deconnecter()}>
            Se déconnecter
          </button>
        </div>
      </nav>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
