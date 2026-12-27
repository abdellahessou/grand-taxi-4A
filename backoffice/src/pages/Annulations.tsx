import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ClientAnnulations } from '../api/types';
import { useApi } from '../auth/session';
import { Barre } from '../commun/Barre';
import { useDiffere } from '../commun/differer';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { jourEtHeure } from '../commun/format';
import { Identite } from '../commun/Identite';
import { PastilleSuspension } from '../commun/Pastille';
import { useSuspension } from '../commun/suspension';
import { Tableau } from '../commun/Tableau';

const entier = (v: string, max: number): number | null => {
  const n = Number(v);
  return v !== '' && Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

/**
 * EF-34 / RM-08 (D10 a) : clients qui annulent après l'acceptation du chauffeur. Le seuil
 * (3 annulations en 30 jours) est une hypothèse : il se règle ici, sans sanction automatique ;
 * le support décide d'une éventuelle suspension.
 */
export function PageAnnulations() {
  const api = useApi();
  // Saisie gardée en texte : un champ vidé ne se transforme pas en 1 pendant la frappe.
  const [joursSaisi, setJours] = useState('30');
  const [minSaisi, setMin] = useState('3');
  const jours = useDiffere(entier(joursSaisi, 365) ?? 30);
  const min = useDiffere(entier(minSaisi, 100) ?? 3);
  const q = useQuery({
    queryKey: ['annulations', jours, min],
    queryFn: ({ signal }) =>
      api.get<ClientAnnulations[]>(`/admin/annulations?jours=${jours}&min=${min}`, signal),
    placeholderData: keepPreviousData,
  });
  const suspension = useSuspension();
  const max = Math.max(1, ...(q.data ?? []).map((c) => c.annulations));

  return (
    <section>
      <EnTetePage titre="Annulations répétées">
        Clients qui annulent souvent après l'acceptation du chauffeur (seuil : hypothèse RM-08).
      </EnTetePage>
      <div className="carte seuil">
        <label>
          Annulations au moins
          <input
            type="number"
            min={1}
            max={100}
            value={minSaisi}
            aria-invalid={entier(minSaisi, 100) === null}
            onChange={(e) => setMin(e.target.value)}
          />
        </label>
        <label>
          Sur les derniers jours
          <input
            type="number"
            min={1}
            max={365}
            value={joursSaisi}
            aria-invalid={entier(joursSaisi, 365) === null}
            onChange={(e) => setJours(e.target.value)}
          />
        </label>
        <p className="aide" role="status">
          {q.data && !q.isPlaceholderData && phrase(q.data.length, min, jours)}
        </p>
      </div>
      <ErreurAction erreur={suspension.erreur} />
      {suspension.fenetre}
      <Etat requete={q}>
        {q.data?.length === 0 && <Vide titre="Aucun client au-dessus du seuil." />}
        {!!q.data?.length && (
          <Tableau className="annulations" aria-busy={q.isPlaceholderData}>
            <thead>
              <tr>
                <th>Client</th>
                <th>Annulations</th>
                <th>Dernière</th>
                <th>État</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((c) => (
                <tr key={c.utilisateurId}>
                  <td>
                    <Identite personne={c} />
                  </td>
                  <td data-libelle="Annulations">
                    <span className="mesure">
                      <strong>{c.annulations}</strong>
                      <Barre part={c.annulations / max} />
                    </span>
                  </td>
                  <td data-libelle="Dernière" className="date">
                    {c.derniere ? jourEtHeure(c.derniere, true) : '—'}
                  </td>
                  <td data-libelle="État">
                    <PastilleSuspension suspendu={c.suspendu} />
                  </td>
                  <td className="actions">
                    <div className="boutons">
                      {c.suspendu ? (
                        <button
                          type="button"
                          className="secondaire"
                          disabled={suspension.enCours}
                          onClick={() => suspension.reactiver(c.utilisateurId)}
                        >
                          Réactiver
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="danger"
                          onClick={() =>
                            suspension.suspendre({ ...c, id: c.utilisateurId, role: 'CLIENT' })
                          }
                        >
                          Suspendre
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </Etat>
    </section>
  );
}

/** « 3 clients ont annulé au moins 3 fois en 30 jours. » */
export function phrase(clients: number, min: number, jours: number): string {
  const qui =
    clients === 0 ? "Aucun client n'a" : clients === 1 ? '1 client a' : `${clients} clients ont`;
  return `${qui} annulé au moins ${min} fois en ${jours} jour${jours > 1 ? 's' : ''}.`;
}
