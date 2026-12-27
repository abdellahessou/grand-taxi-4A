import type { ReactNode } from 'react';
import logo from '../assets/taxikbir-logo-fond-sombre.svg';

const ARRETS = [
  [20, 290],
  [180, 190],
  [330, 190],
  [440, 80],
  [580, 40],
] as const;

/**
 * Cadre des écrans sans menu : la connexion et le mot de passe imposé. Le logo et le dessin
 * d'une ligne d'un côté, le formulaire de l'autre ; sur téléphone, le logo seul au-dessus.
 */
export function CadreConnexion({ children }: { children: ReactNode }) {
  return (
    <main className="connexion">
      <div className="presentation">
        <img src={logo} alt="TaxiKbir" />
        <svg viewBox="0 0 600 330" aria-hidden="true">
          <polyline points={ARRETS.map((a) => a.join(',')).join(' ')} />
          {ARRETS.map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="15" />
          ))}
        </svg>
        <p>Suivre les grands taxis de la ville, ligne par ligne.</p>
      </div>
      <div className="saisie">
        <div>{children}</div>
      </div>
    </main>
  );
}
