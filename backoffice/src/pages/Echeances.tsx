import { useQuery } from '@tanstack/react-query';
import type { Echeance } from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, Vide } from '../commun/Etat';
import { Pastille } from '../commun/Pastille';
import { Tableau } from '../commun/Tableau';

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
      <EnTetePage titre="Échéances">
        Pièces à renouveler dans les 30 jours ou déjà expirées. Contacter le chauffeur ou le
        titulaire de l'agrément.
      </EnTetePage>
      <Etat requete={q}>
        {q.data?.length === 0 && <Vide titre="Aucune échéance proche." />}
        {!!q.data?.length && (
          <Tableau>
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
                  <td data-libelle="Pièce">{e.type === 'PERMIS' ? 'Permis de confiance' : `Agrément ${e.agrement?.numero}`}</td>
                  <td data-libelle="Concerne">
                    {e.chauffeur
                      ? `${[e.chauffeur.prenom, e.chauffeur.nom].filter(Boolean).join(' ')} · ${e.chauffeur.telephone}`
                      : `${e.agrement?.titulaire}${e.agrement?.numeroTaxi ? ` · taxi n° ${e.agrement.numeroTaxi}` : ''}`}
                  </td>
                  <td data-libelle="Fin">{e.dateFin}</td>
                  <td data-libelle="Délai">
                    {e.joursRestants < 0 ? (
                      <Pastille ton="refus" icone="alerte">
                        {delai(e.joursRestants)}
                      </Pastille>
                    ) : (
                      <Pastille ton="attente">{delai(e.joursRestants)}</Pastille>
                    )}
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
