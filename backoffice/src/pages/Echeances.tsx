import { useQuery } from '@tanstack/react-query';
import type { Echeance } from '../api/types';
import { useApi } from '../auth/session';
import { Etat } from '../commun/Etat';

/** « dans 12 j », « aujourd'hui », « expiré depuis 3 j ». */
export function delai(jours: number): string {
  if (jours === 0) return "expire aujourd'hui";
  return jours > 0 ? `dans ${jours} j` : `expiré depuis ${-jours} j`;
}

/**
 * EF-54 / RM-22 : permis de confiance et agréments qui expirent dans les 30 jours
 * (paramètre alerte_echeance_j) ou ont expiré, du plus urgent au moins urgent. D11 a : c'est
 * une alerte seulement ; bloquer le service à l'échéance reste l'hypothèse HR-14.
 */
export function PageEcheances() {
  const api = useApi();
  const q = useQuery({
    queryKey: ['echeances'],
    queryFn: () => api.get<Echeance[]>('/admin/echeances'),
  });
  return (
    <section>
      <h1>Échéances</h1>
      <p className="discret">
        Pièces à renouveler dans les 30 jours ou déjà expirées. Contacter le chauffeur ou le
        titulaire de l'agrément.
      </p>
      <Etat chargement={q.isPending} erreur={q.error}>
        {q.data?.length === 0 && <p className="discret">Aucune échéance proche.</p>}
        {!!q.data?.length && (
          <table>
            <thead>
              <tr>
                <th>Pièce</th>
                <th>Concerne</th>
                <th>Fin</th>
                <th>Délai</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((e) => (
                <tr key={`${e.type}-${e.chauffeur?.id ?? e.agrement?.id}`}>
                  <td>{e.type === 'PERMIS' ? 'Permis de confiance' : `Agrément ${e.agrement?.numero}`}</td>
                  <td>
                    {e.chauffeur
                      ? `${[e.chauffeur.prenom, e.chauffeur.nom].filter(Boolean).join(' ')} · ${e.chauffeur.telephone}`
                      : `${e.agrement?.titulaire}${e.agrement?.numeroTaxi ? ` · taxi n° ${e.agrement.numeroTaxi}` : ''}`}
                  </td>
                  <td>{e.dateFin}</td>
                  <td>
                    <span className={`pastille ${e.joursRestants < 0 ? 'ECHU' : 'EN_ATTENTE'}`}>
                      {delai(e.joursRestants)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Etat>
    </section>
  );
}
