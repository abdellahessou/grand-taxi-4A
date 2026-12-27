import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { Compte, MotDePasseTemporaire as Mdp } from '../api/types';
import { useApi, useSession } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { dateHeure } from '../commun/format';
import { MotDePasseTemporaire } from '../commun/MotDePasseTemporaire';
import { Tableau } from '../commun/Tableau';

const ROLES: Record<Compte['role'], string> = {
  CLIENT: 'Client',
  CHAUFFEUR: 'Chauffeur',
  ADMIN: 'Administrateur',
  SUPPORT: 'Support',
};

/**
 * EF-32 : recherche par téléphone, suspension et réactivation. Suspendre révoque les refresh
 * tokens ; un compte ADMIN ne se suspend pas, ni son propre compte (refus de l'API).
 * 6-A : prénom, nom et CIN (masqué par l'API pour le SUPPORT, RM-21) ; mot de passe oublié
 * d'un client ou d'un chauffeur : le support génère un mot de passe temporaire (EF-59).
 */
export function PageComptes() {
  const api = useApi();
  const { utilisateur } = useSession();
  const qc = useQueryClient();
  const [saisie, setSaisie] = useState('');
  const [recherche, setRecherche] = useState('');
  const q = useQuery({
    queryKey: ['comptes', recherche],
    queryFn: () =>
      api.get<Compte[]>(`/admin/utilisateurs${recherche ? `?telephone=${encodeURIComponent(recherche)}` : ''}`),
  });
  const suspendre = useMutation({
    mutationFn: (v: { id: string; suspendu: boolean }) =>
      api.patch(`/admin/utilisateurs/${v.id}/suspension`, { suspendu: v.suspendu }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['comptes'] }),
  });
  const [genere, setGenere] = useState<(Mdp & { pour: string }) | null>(null);
  const reinitialiser = useMutation({
    mutationFn: (c: Compte) =>
      api.post<Mdp>(`/admin/utilisateurs/${c.id}/mot-de-passe-temporaire`),
    onSuccess: (r, c) => {
      setGenere({ ...r, pour: c.telephone ?? '' });
      void qc.invalidateQueries({ queryKey: ['comptes'] });
    },
  });

  function chercher(e: FormEvent) {
    e.preventDefault();
    setRecherche(saisie.trim());
  }

  return (
    <section>
      <EnTetePage titre="Comptes" />
      <form className="filtres" onSubmit={chercher} role="search">
        <label>
          Téléphone
          <input value={saisie} onChange={(e) => setSaisie(e.target.value)} inputMode="tel" />
        </label>
        <button type="submit">Chercher</button>
      </form>
      <ErreurAction erreur={suspendre.error ?? reinitialiser.error} />
      {genere && (
        <MotDePasseTemporaire
          pour={genere.pour}
          motDePasse={genere.motDePasseTemporaire}
          expireLe={genere.expireLe}
          onFermer={() => setGenere(null)}
        />
      )}
      <Etat requete={q}>
        <Tableau>
          <thead>
            <tr>
              <th>Téléphone</th>
              <th>Nom</th>
              <th>Rôle</th>
              <th>CIN</th>
              <th>Créé le</th>
              <th>État</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {q.data?.map((c) => {
              const protege = c.role === 'ADMIN' || c.id === utilisateur?.id;
              // EF-59 : seulement les comptes des apps, jamais un compte du back-office.
              const reinitialisable = c.role === 'CLIENT' || c.role === 'CHAUFFEUR';
              const telephone = c.telephone ?? '—';
              return (
                <tr key={c.id}>
                  <td data-libelle="Téléphone">{telephone}</td>
                  <td data-libelle="Nom">{[c.prenom, c.nom].filter(Boolean).join(' ') || '—'}</td>
                  <td data-libelle="Rôle">{ROLES[c.role]}</td>
                  <td data-libelle="CIN">{c.cin ?? ''}</td>
                  <td data-libelle="Créé le">{dateHeure(c.creeLe)}</td>
                  <td data-libelle="État">
                    {c.suspendu ? 'Suspendu' : 'Actif'}
                    {c.motDePasseTemporaire && (
                      <div className="discret">Mot de passe temporaire</div>
                    )}
                  </td>
                  <td className="actions">
                    {reinitialisable && (
                      <button
                        type="button"
                        className="secondaire"
                        aria-label={`Mot de passe temporaire pour ${telephone}`}
                        onClick={() => reinitialiser.mutate(c)}
                      >
                        Nouveau mot de passe
                      </button>
                    )}
                    {!protege && (
                      <button
                        type="button"
                        className={c.suspendu ? undefined : 'secondaire'}
                        aria-label={`${c.suspendu ? 'Réactiver' : 'Suspendre'} ${telephone}`}
                        onClick={() => suspendre.mutate({ id: c.id, suspendu: !c.suspendu })}
                      >
                        {c.suspendu ? 'Réactiver' : 'Suspendre'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Tableau>
        {q.data?.length === 0 && <Vide titre="Aucun compte." />}
      </Etat>
    </section>
  );
}
