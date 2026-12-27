import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import type { Role } from '../api/client';
import logo from '../assets/taxikbir-logo-fond-sombre.svg';
import { useSession } from '../auth/session';
import { Avatar } from '../commun/Avatar';
import { telephoneLisible } from '../commun/format';
import { Icone } from '../commun/Icone';
import { useCompteurs } from './compteurs';
import { groupesPour } from './menu';

/** Même limite que dans styles.css : au-dessus, le menu est fixe et ne s'ouvre pas. */
const MENU_FIXE = '(min-width: 820px)';

/**
 * Cadre commun à l'ADMIN et au SUPPORT : menu groupé à gauche et page à droite. Sous 820 px, le
 * menu s'ouvre avec le bouton de la barre du haut. Il se ferme avec son bouton, avec Échap, au
 * choix d'une page ou en touchant le fond. Pendant ce temps, le reste de la page est inerte et
 * le focus reste dans le menu ; à la fermeture, il revient sur le bouton d'ouverture.
 */
export function Cadre() {
  const { utilisateur } = useSession();
  const [ouvert, setOuvert] = useState(false);
  const boutonOuvrir = useRef<HTMLButtonElement>(null);
  const boutonFermer = useRef<HTMLButtonElement>(null);
  const fermer = () => setOuvert(false);

  useEffect(() => {
    if (!ouvert) return;
    const retour = boutonOuvrir.current;
    boutonFermer.current?.focus();
    const clavier = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOuvert(false);
    };
    // Fenêtre élargie ou tablette tournée : le menu redevient fixe, la page ne reste pas inerte.
    const large = window.matchMedia?.(MENU_FIXE);
    const elargi = () => {
      if (large?.matches) setOuvert(false);
    };
    document.addEventListener('keydown', clavier);
    large?.addEventListener('change', elargi);
    return () => {
      document.removeEventListener('keydown', clavier);
      large?.removeEventListener('change', elargi);
      retour?.focus();
    };
  }, [ouvert]);

  if (!utilisateur) return null;
  return (
    <div className={`cadre${ouvert ? ' menu-ouvert' : ''}`}>
      <header className="barre-haut" inert={ouvert}>
        <img src={logo} alt="TaxiKbir" />
        <button
          ref={boutonOuvrir}
          type="button"
          className="icone-seule"
          aria-label="Ouvrir le menu"
          aria-expanded={ouvert}
          aria-controls="menu"
          onClick={() => setOuvert(true)}
        >
          <Icone nom="menu" taille={20} />
        </button>
      </header>
      {ouvert && (
        <>
          <div className="voile" onClick={fermer} />
          <button
            ref={boutonFermer}
            type="button"
            className="secondaire icone-seule fermer-menu"
            aria-label="Fermer le menu"
            onClick={fermer}
          >
            <Icone nom="fermer" />
          </button>
        </>
      )}
      <Menu role={utilisateur.role} telephone={utilisateur.telephone} surChoix={fermer} />
      <main inert={ouvert}>
        <Outlet />
      </main>
    </div>
  );
}

function Menu({
  role,
  telephone,
  surChoix,
}: {
  role: Role;
  telephone: string | null;
  surChoix: () => void;
}) {
  const { deconnecter } = useSession();
  const compteurs = useCompteurs(role);
  const nom = role === 'ADMIN' ? 'Administrateur' : 'Support';
  return (
    <nav id="menu" className="menu" aria-label="Menu principal">
      <img className="marque" src={logo} alt="TaxiKbir" />
      <div className="groupes">
        {groupesPour(role).map((g) => (
          <div key={g.titre}>
            <p id={`menu-${g.titre}`}>{g.titre}</p>
            <ul aria-labelledby={`menu-${g.titre}`}>
              {g.entrees.map((e) => (
                <li key={e.chemin}>
                  <NavLink to={e.chemin} onClick={surChoix}>
                    <Icone nom={e.icone} />
                    <span>{e.libelle}</span>
                    <Compteur nombre={compteurs[e.chemin]} />
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="compte">
        <Avatar texte={nom.charAt(0)} jaune />
        <div>
          <strong>{nom}</strong>
          <span>{telephoneLisible(telephone)}</span>
        </div>
        <button
          type="button"
          className="icone-seule"
          aria-label="Se déconnecter"
          title="Se déconnecter"
          onClick={() => void deconnecter()}
        >
          <Icone nom="deconnexion" />
        </button>
      </div>
    </nav>
  );
}

/**
 * Pastille jaune d'une entrée. À zéro ou sans réponse de l'API, rien ne s'affiche. L'API rend 200
 * lignes au plus : au-delà de 99, le nombre exact n'est pas affiché. Les espaces entre les
 * éléments séparent les mots pour un lecteur d'écran (« Signalements 2 à traiter »).
 */
function Compteur({ nombre }: { nombre: number | undefined }) {
  if (!nombre) return null;
  return (
    <>
      {' '}
      <span className="compteur">
        {nombre > 99 ? '99+' : nombre} <span className="hors-ecran">à traiter</span>
      </span>
    </>
  );
}
