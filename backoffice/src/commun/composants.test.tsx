import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { initiales } from './Avatar';
import { ChampRecherche } from './ChampRecherche';
import { Confirmation } from './Confirmation';
import { FiltreSegments } from './FiltreSegments';
import { telephoneLisible } from './format';
import { PastilleStatut } from './Pastille';

describe('composants communs', () => {
  it('Confirmation : « Annuler » et Échap ferment, seul le bouton rouge confirme', async () => {
    const surConfirmer = vi.fn();
    const surFermer = vi.fn();
    render(
      <Confirmation
        titre="Suspendre ce compte ?"
        texte="Le client ne pourra plus se connecter."
        action="Suspendre le compte"
        surConfirmer={surConfirmer}
        surFermer={surFermer}
      />,
    );
    const fenetre = screen.getByRole('dialog', { name: 'Suspendre ce compte ?' });
    expect(fenetre).toHaveAccessibleDescription('Le client ne pourra plus se connecter.');
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fenetre.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(surFermer).toHaveBeenCalledTimes(2);
    expect(surConfirmer).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Suspendre le compte' }));
    expect(surConfirmer).toHaveBeenCalledOnce();
  });

  it("Confirmation : pendant l'envoi, ni double clic ni fermeture ; l'erreur s'affiche dedans", () => {
    const surFermer = vi.fn();
    render(
      <Confirmation
        titre="Suspendre ce compte ?"
        texte="…"
        action="Suspendre le compte"
        enCours
        erreur={new Error('Compte protégé')}
        surConfirmer={() => {}}
        surFermer={surFermer}
      />,
    );
    expect(screen.getByRole('button', { name: 'Suspendre le compte' })).toBeDisabled();
    screen.getByRole('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(surFermer).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Compte protégé');
  });

  it('FiltreSegments : un seul choix actif, compteur affiché seulement s’il est connu', async () => {
    const surChoix = vi.fn();
    render(
      <FiltreSegments
        libelle="État du compte"
        segments={[
          { valeur: 'tous', libelle: 'Tous', nombre: 8 },
          { valeur: 'suspendus', libelle: 'Suspendus' },
        ]}
        valeur="tous"
        surChoix={surChoix}
      />,
    );
    expect(screen.getByRole('button', { name: 'Tous 8', pressed: true })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Suspendus', pressed: false }));
    expect(surChoix).toHaveBeenCalledWith('suspendus');
  });

  it('ChampRecherche : champ nommé et saisie transmise', async () => {
    function Essai() {
      const [v, setV] = useState('');
      return <ChampRecherche libelle="Nom ou téléphone" valeur={v} surChangement={setV} />;
    }
    render(<Essai />);
    const champ = screen.getByRole('searchbox', { name: 'Nom ou téléphone' });
    await userEvent.type(champ, 'Bennani');
    expect(champ).toHaveValue('Bennani');
  });

  it('PastilleStatut : toujours une icône et un texte, même pour un statut inconnu', () => {
    const { container } = render(
      <>
        <PastilleStatut statut="REFUSE" />
        <PastilleStatut statut="NOUVEAU" />
      </>,
    );
    expect(screen.getByText('Refusé')).toBeInTheDocument();
    expect(screen.getByText('NOUVEAU')).toBeInTheDocument();
    expect(container.querySelectorAll('.pastille svg')).toHaveLength(2);
  });

  it('initiales et téléphone lisible', () => {
    expect(initiales('Salma', 'Bennani')).toBe('SB');
    expect(initiales('élodie', null)).toBe('É');
    expect(initiales(null, null)).toBe('');
    expect(telephoneLisible('+212600000008')).toBe('+212 600 00 00 08');
    expect(telephoneLisible('0600000001')).toBe('0600000001');
    expect(telephoneLisible(null)).toBe('—');
  });
});
