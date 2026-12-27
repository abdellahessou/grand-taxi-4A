import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReservationDetail, Signalement, StatutSignalement } from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { dateHeure, LIBELLES_ACTEUR, LIBELLES_MOTIF, LIBELLES_STATUT } from '../commun/format';
import { Pastille, PastilleStatut } from '../commun/Pastille';

/**
 * EF-31 (D9 a) : le support lit le signalement et l'historique de la course, puis le traite
 * (suite donnée, par exemple une suspension) ou le classe sans suite. Le back-office garde
 * qui l'a traité et quand.
 */
export function PageSignalements() {
  const api = useApi();
  const qc = useQueryClient();
  const [statut, setStatut] = useState<StatutSignalement | ''>('OUVERT');
  const [ouvert, setOuvert] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['signalements', statut],
    queryFn: () =>
      api.get<Signalement[]>(`/admin/signalements${statut ? `?statut=${statut}` : ''}`),
  });
  const traiter = useMutation({
    mutationFn: (v: { id: string; statut: StatutSignalement }) =>
      api.patch(`/admin/signalements/${v.id}`, { statut: v.statut }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['signalements'] }),
  });
  const suspendre = useMutation({
    mutationFn: (v: { utilisateurId: string; suspendu: boolean }) =>
      api.patch(`/admin/utilisateurs/${v.utilisateurId}/suspension`, { suspendu: v.suspendu }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['signalements'] }),
  });

  return (
    <section>
      <EnTetePage titre="Signalements" />
      <label className="filtre">
        Statut
        <select value={statut} onChange={(e) => setStatut(e.target.value as StatutSignalement | '')}>
          <option value="OUVERT">Ouverts</option>
          <option value="TRAITE">Traités</option>
          <option value="CLASSE">Classés sans suite</option>
          <option value="">Tous</option>
        </select>
      </label>
      <ErreurAction erreur={traiter.error ?? suspendre.error} />
      <Etat requete={q}>
        {q.data?.length === 0 && <Vide titre="Aucun signalement." />}
        {q.data?.map((s) => (
          <article key={s.id} className="carte">
            <header>
              <h2>{LIBELLES_MOTIF[s.motif] ?? s.motif}</h2>
              <PastilleStatut statut={s.statut} />
              <span className="discret">{dateHeure(s.creeLe)}</span>
            </header>
            <p>
              Client {s.auteur.telephone} → chauffeur {s.chauffeur.telephone}
              {s.chauffeur.suspendu && <Pastille ton="refus">Chauffeur suspendu</Pastille>}
            </p>
            {s.traiteLe && (
              <p className="discret">
                {LIBELLES_STATUT[s.statut]} le {dateHeure(s.traiteLe)} par {s.traitePar ?? 'compte supprimé'}
              </p>
            )}
            <div className="actions">
              {s.reservationId && (
                <button
                  type="button"
                  className="secondaire"
                  onClick={() => setOuvert(ouvert === s.id ? null : s.id)}
                  aria-expanded={ouvert === s.id}
                >
                  Historique de la course
                </button>
              )}
              <button
                type="button"
                className="secondaire"
                onClick={() =>
                  suspendre.mutate({ utilisateurId: s.chauffeur.id, suspendu: !s.chauffeur.suspendu })
                }
              >
                {s.chauffeur.suspendu ? 'Réactiver le chauffeur' : 'Suspendre le chauffeur'}
              </button>
              {s.statut === 'OUVERT' ? (
                <>
                  <button type="button" onClick={() => traiter.mutate({ id: s.id, statut: 'TRAITE' })}>
                    Marquer traité
                  </button>
                  <button
                    type="button"
                    className="secondaire"
                    onClick={() => traiter.mutate({ id: s.id, statut: 'CLASSE' })}
                  >
                    Classer sans suite
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="secondaire"
                  onClick={() => traiter.mutate({ id: s.id, statut: 'OUVERT' })}
                >
                  Rouvrir
                </button>
              )}
            </div>
            {ouvert === s.id && s.reservationId && <Historique reservationId={s.reservationId} />}
          </article>
        ))}
      </Etat>
    </section>
  );
}

const LIBELLES_ETAT: Record<string, string> = {
  DEMANDEE: 'Demandée',
  ACCEPTEE: 'Acceptée',
  EN_APPROCHE: 'En approche',
  A_BORD: 'À bord',
  TERMINEE: 'Terminée',
  REFUSEE: 'Refusée',
  ANNULEE: 'Annulée',
  EXPIREE: 'Expirée',
  NON_PRESENTE: 'Client absent',
};

/** Transitions de la réservation (GET /reservations/:id, ouvert au support depuis 4C). */
function Historique({ reservationId }: { reservationId: string }) {
  const api = useApi();
  const q = useQuery({
    queryKey: ['reservation', reservationId],
    queryFn: () => api.get<ReservationDetail>(`/reservations/${reservationId}`),
  });
  return (
    <Etat requete={q}>
      {q.data && (
        <div className="historique">
          <p>
            Taxi n° {q.data.numeroTaxi} · {q.data.ligneNom} · {q.data.nbPlaces} place(s)
          </p>
          <ol aria-label="Historique de la course">
            {q.data.transitions.map((t, i) => (
              <li key={i}>
                {dateHeure(t.horodatage)} · {LIBELLES_ETAT[t.vers] ?? t.vers} ({LIBELLES_ACTEUR[t.acteur] ?? 'système'})
              </li>
            ))}
          </ol>
        </div>
      )}
    </Etat>
  );
}
