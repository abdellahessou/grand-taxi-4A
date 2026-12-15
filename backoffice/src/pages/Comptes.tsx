import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { Compte } from '../api/types';
import { useApi, useSession } from '../auth/session';
import { Etat, ErreurAction } from '../commun/Etat';
import { dateHeure } from '../commun/format';

const ROLES: Record<Compte['role'], string> = {
  CLIENT: 'Client',
  CHAUFFEUR: 'Chauffeur',
  ADMIN: 'Administrateur',
  SUPPORT: 'Support',
};

/**
 * EF-32 : recherche par téléphone, suspension et réactivation. Suspendre révoque les refresh
 * tokens ; un compte ADMIN ne se suspend pas, ni son propre compte (refus de l'API).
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

  function chercher(e: FormEvent) {
    e.preventDefault();
    setRecherche(saisie.trim());
  }

  return (
    <section>
      <h1>Comptes</h1>
      <form className="filtres" onSubmit={chercher} role="search">
        <label>
          Téléphone
          <input value={saisie} onChange={(e) => setSaisie(e.target.value)} inputMode="tel" />
        </label>
        <button type="submit">Chercher</button>
      </form>
      <ErreurAction erreur={suspendre.error} />
      <Etat chargement={q.isPending} erreur={q.error}>
        <table>
          <thead>
            <tr>
              <th>Téléphone</th>
              <th>Rôle</th>
              <th>Créé le</th>
              <th>État</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {q.data?.map((c) => {
              const protege = c.role === 'ADMIN' || c.id === utilisateur?.id;
              return (
                <tr key={c.id}>
                  <td>{c.telephone}</td>
                  <td>{ROLES[c.role]}</td>
                  <td>{dateHeure(c.creeLe)}</td>
                  <td>{c.suspendu ? 'Suspendu' : 'Actif'}</td>
                  <td>
                    {!protege && (
                      <button
                        type="button"
                        className={c.suspendu ? undefined : 'secondaire'}
                        aria-label={`${c.suspendu ? 'Réactiver' : 'Suspendre'} ${c.telephone}`}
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
        </table>
        {q.data?.length === 0 && <p className="discret">Aucun compte.</p>}
      </Etat>
    </section>
  );
}
