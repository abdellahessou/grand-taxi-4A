import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { adresse } from '../api/adresse';
import type { Evaluation, ResumeEvaluations } from '../api/types';
import { useApi } from '../auth/session';
import { Barre } from '../commun/Barre';
import { ChampRecherche } from '../commun/ChampRecherche';
import { useDiffere } from '../commun/differer';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { Etoiles } from '../commun/Etoiles';
import { FiltreSegments } from '../commun/FiltreSegments';
import { jourEtHeure, nombre, quantite } from '../commun/format';
import { Icone } from '../commun/Icone';
import { Identite } from '../commun/Identite';
import { Pastille } from '../commun/Pastille';
import { Tableau } from '../commun/Tableau';

type Visibilite = 'toutes' | 'visibles' | 'masquees';
const NOTES = ['5', '4', '3', '2', '1'] as const;

/** Chiffres seulement, avec un « + » possible au début : c'est ce que l'API accepte. */
export const numeroCherche = (saisie: string) =>
  saisie
    .replace(/[^\d+]/g, '')
    .replace(/(?!^)\+/g, '')
    .replace(/^\+$/, '')
    .slice(0, 20);

/**
 * EF-33 : masquer une évaluation abusive. La note moyenne du chauffeur est recalculée par
 * l'API dans la même transaction (RM-10) ; on peut la réafficher. Filtres, compteurs et moyenne
 * viennent de l'API : la liste s'arrête à 200 évaluations.
 */
export function PageEvaluations() {
  const api = useApi();
  const qc = useQueryClient();
  const [visibilite, setVisibilite] = useState<Visibilite>('toutes');
  const [note, setNote] = useState('');
  const [saisie, setSaisie] = useState('');
  const telephone = useDiffere(numeroCherche(saisie));
  const recherche = { ...(note && { note }), ...(telephone && { telephone }) };
  const filtres = {
    ...recherche,
    ...(visibilite !== 'toutes' && { masquee: String(visibilite === 'masquees') }),
  };
  const q = useQuery({
    queryKey: ['evaluations', 'liste', filtres],
    queryFn: ({ signal }) => api.get<Evaluation[]>(adresse('/admin/evaluations', filtres), signal),
    placeholderData: keepPreviousData,
  });
  const resume = useQuery({
    queryKey: ['evaluations', 'resume', recherche],
    queryFn: ({ signal }) =>
      api.get<ResumeEvaluations>(adresse('/admin/evaluations/resume', recherche), signal),
    placeholderData: keepPreviousData,
  });
  const masquer = useMutation({
    mutationFn: (v: { reservationId: string; masquee: boolean }) =>
      api.patch(`/admin/evaluations/${v.reservationId}`, { masquee: v.masquee }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['evaluations'] }),
  });

  const r = resume.data;
  const total = r && { toutes: r.total, visibles: r.visibles, masquees: r.masquees }[visibilite];
  const filtree = visibilite !== 'toutes' || note !== '' || saisie !== '';

  return (
    <section>
      <EnTetePage titre="Évaluations">
        Masquer une note abusive. La moyenne du chauffeur est recalculée aussitôt.
      </EnTetePage>
      {r && <Moyenne r={r} />}
      <div className="filtres" role="search">
        <FiltreSegments
          libelle="Visibilité"
          valeur={visibilite}
          surChoix={setVisibilite}
          segments={[
            { valeur: 'toutes', libelle: 'Toutes', nombre: r?.total },
            { valeur: 'visibles', libelle: 'Visibles', nombre: r?.visibles },
            { valeur: 'masquees', libelle: 'Masquées', nombre: r?.masquees },
          ]}
        />
        <select aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)}>
          <option value="">Toutes les notes</option>
          {NOTES.map((n) => (
            <option key={n} value={n}>
              Note {n}
            </option>
          ))}
        </select>
        <ChampRecherche
          libelle="Téléphone du client ou du chauffeur"
          valeur={saisie}
          surChangement={setSaisie}
        />
      </div>
      <ErreurAction erreur={masquer.error ?? resume.error} />
      <Etat requete={q}>
        {q.data?.length === 0 && (
          <Vide titre="Aucune évaluation.">
            {filtree && 'Aucune évaluation ne correspond à la recherche et aux filtres.'}
          </Vide>
        )}
        {!!q.data?.length && (
          <Tableau
            className="evaluations"
            aria-busy={q.isPlaceholderData}
            pied={
              total !== undefined && total > q.data.length
                ? `${quantite(q.data.length, 'évaluation affichée', 'évaluations affichées')} sur ${total}, de la plus récente à la plus ancienne. Précisez la recherche pour voir les autres.`
                : undefined
            }
          >
            <thead>
              <tr>
                <th>Note</th>
                <th>Client</th>
                <th>Chauffeur</th>
                <th>Ligne</th>
                <th>Date</th>
                <th>État</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((e) => (
                <tr key={e.reservationId}>
                  <td data-libelle="Note">
                    <Etoiles note={e.note} />
                  </td>
                  <td data-libelle="Client">
                    <Identite
                      sansAvatar
                      personne={{ prenom: e.clientPrenom, nom: e.clientNom, telephone: e.clientTelephone }}
                    />
                  </td>
                  <td data-libelle="Chauffeur">
                    <Identite
                      personne={e.chauffeur}
                      detail={
                        e.chauffeur.noteMoyenne === null
                          ? 'aucune note visible'
                          : `moyenne ${nombre(e.chauffeur.noteMoyenne, 1)}`
                      }
                    />
                  </td>
                  <td data-libelle="Ligne">{e.ligneNom}</td>
                  <td data-libelle="Date" className="date">
                    {jourEtHeure(e.creeLe, true)}
                  </td>
                  <td data-libelle="État">
                    {e.masquee ? (
                      <Pastille ton="neutre" icone="interdit">
                        Masquée
                      </Pastille>
                    ) : (
                      <Pastille ton="succes">Visible</Pastille>
                    )}
                  </td>
                  <td className="actions">
                    <div className="boutons">
                      <button
                        type="button"
                        className="secondaire"
                        disabled={masquer.isPending}
                        onClick={() =>
                          masquer.mutate({ reservationId: e.reservationId, masquee: !e.masquee })
                        }
                      >
                        {e.masquee ? 'Réafficher' : 'Masquer'}
                      </button>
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

/** Moyenne et répartition des notes visibles ; elles suivent le téléphone cherché, pas la note. */
function Moyenne({ r }: { r: ResumeEvaluations }) {
  const notees = NOTES.reduce((somme, n) => somme + r.repartition[n], 0);
  const max = Math.max(...NOTES.map((n) => r.repartition[n]));
  if (r.moyenne === null) {
    return (
      <p className="note-info">
        <Icone nom="info" />
        Aucune note visible : pas de moyenne.
      </p>
    );
  }
  return (
    <div className="carte moyenne">
      <div>
        <strong>{nombre(r.moyenne, 1)}</strong>
        <Etoiles note={Math.round(r.moyenne)} />
        <span className="aide">
          {notees > 1 ? `moyenne des ${nombre(notees, 0)} notes visibles` : 'une seule note visible'}
        </span>
      </div>
      <ul aria-label="Répartition des notes visibles">
        {NOTES.map((n) => (
          <li key={n}>
            <span>
              {n}
              <span className="hors-ecran"> sur 5 : </span>
            </span>
            <Barre part={r.repartition[n] / max} ton="jaune" />
            <span>{r.repartition[n]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
