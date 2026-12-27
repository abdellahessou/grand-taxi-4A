import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ClientAnnulations } from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { dateHeure } from '../commun/format';
import { Tableau } from '../commun/Tableau';

/**
 * EF-34 / RM-08 (D10 a) : clients qui annulent après l'acceptation du chauffeur. Le seuil
 * (3 annulations en 30 jours) est une hypothèse : il se règle ici, sans sanction automatique ;
 * le support décide d'une éventuelle suspension.
 */
export function PageAnnulations() {
  const api = useApi();
  const qc = useQueryClient();
  // Saisie gardée en texte : un champ vidé ne se transforme pas en 1 pendant la frappe.
  const [joursSaisi, setJours] = useState('30');
  const [minSaisi, setMin] = useState('3');
  const entier = (v: string, max: number, defaut: number) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= max ? n : defaut;
  };
  const jours = entier(joursSaisi, 365, 30);
  const min = entier(minSaisi, 100, 3);
  const q = useQuery({
    queryKey: ['annulations', jours, min],
    queryFn: () => api.get<ClientAnnulations[]>(`/admin/annulations?jours=${jours}&min=${min}`),
  });
  const suspendre = useMutation({
    mutationFn: (v: { id: string; suspendu: boolean }) =>
      api.patch(`/admin/utilisateurs/${v.id}/suspension`, { suspendu: v.suspendu }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['annulations'] }),
  });

  return (
    <section>
      <EnTetePage titre="Annulations répétées">
        Annulations par le client après l'acceptation du chauffeur. Seuil par défaut : hypothèse à
        valider (RM-08).
      </EnTetePage>
      <div className="filtres">
        <label>
          Au moins
          <input type="number" min={1} max={100} value={minSaisi} onChange={(e) => setMin(e.target.value)} />
          annulation(s)
        </label>
        <label>
          sur les
          <input type="number" min={1} max={365} value={joursSaisi} onChange={(e) => setJours(e.target.value)} />
          derniers jours
        </label>
      </div>
      <ErreurAction erreur={suspendre.error} />
      <Etat requete={q}>
        <Tableau>
          <thead>
            <tr>
              <th>Client</th>
              <th>Annulations</th>
              <th>Dernière</th>
              <th>État</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {q.data?.map((c) => (
              <tr key={c.utilisateurId}>
                <td data-libelle="Client">{c.telephone}</td>
                <td data-libelle="Annulations">{c.annulations}</td>
                <td data-libelle="Dernière">{dateHeure(c.derniere)}</td>
                <td data-libelle="État">{c.suspendu ? 'Suspendu' : 'Actif'}</td>
                <td>
                  <button
                    type="button"
                    className="secondaire"
                    onClick={() => suspendre.mutate({ id: c.utilisateurId, suspendu: !c.suspendu })}
                  >
                    {c.suspendu ? 'Réactiver' : 'Suspendre'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </Tableau>
        {q.data?.length === 0 && <Vide titre="Aucun client au-dessus du seuil." />}
      </Etat>
    </section>
  );
}
