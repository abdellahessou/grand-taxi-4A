import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { Evaluation } from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { dateHeure } from '../commun/format';
import { Tableau } from '../commun/Tableau';

/**
 * EF-33 : masquer une évaluation abusive. La note moyenne du chauffeur est recalculée par
 * l'API dans la même transaction (RM-10) ; on peut la réafficher.
 */
export function PageEvaluations() {
  const api = useApi();
  const qc = useQueryClient();
  const [filtre, setFiltre] = useState<'' | 'true' | 'false'>('');
  const q = useQuery({
    queryKey: ['evaluations', filtre],
    queryFn: () => api.get<Evaluation[]>(`/admin/evaluations${filtre ? `?masquee=${filtre}` : ''}`),
  });
  const masquer = useMutation({
    mutationFn: (v: { reservationId: string; masquee: boolean }) =>
      api.patch(`/admin/evaluations/${v.reservationId}`, { masquee: v.masquee }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['evaluations'] }),
  });

  return (
    <section>
      <EnTetePage titre="Évaluations" />
      <label className="filtre">
        Afficher
        <select value={filtre} onChange={(e) => setFiltre(e.target.value as '' | 'true' | 'false')}>
          <option value="">Toutes</option>
          <option value="false">Visibles</option>
          <option value="true">Masquées</option>
        </select>
      </label>
      <ErreurAction erreur={masquer.error} />
      <Etat requete={q}>
        <Tableau>
          <thead>
            <tr>
              <th>Date</th>
              <th>Note</th>
              <th>Client</th>
              <th>Chauffeur</th>
              <th>Moyenne du chauffeur</th>
              <th>Ligne</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {q.data?.map((e) => (
              <tr key={e.reservationId} className={e.masquee ? 'masquee' : undefined}>
                <td data-libelle="Date">{dateHeure(e.creeLe)}</td>
                <td data-libelle="Note">{e.note} / 5</td>
                <td data-libelle="Client">{e.clientTelephone}</td>
                <td data-libelle="Chauffeur">{e.chauffeur.telephone}</td>
                <td data-libelle="Moyenne du chauffeur">{e.chauffeur.noteMoyenne ?? '—'}</td>
                <td data-libelle="Ligne">{e.ligneNom}</td>
                <td>
                  <button
                    type="button"
                    className="secondaire"
                    onClick={() => masquer.mutate({ reservationId: e.reservationId, masquee: !e.masquee })}
                  >
                    {e.masquee ? 'Réafficher' : 'Masquer'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </Tableau>
        {q.data?.length === 0 && <Vide titre="Aucune évaluation." />}
      </Etat>
    </section>
  );
}
