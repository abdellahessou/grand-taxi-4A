import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  CompteursSignalements,
  ReservationDetail,
  Signalement,
  StatutSignalement,
} from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { FiltreSegments } from '../commun/FiltreSegments';
import {
  jour,
  jourEtHeure,
  LIBELLES_ACTEUR,
  LIBELLES_MOTIF,
  LIBELLES_STATUT,
  nomComplet,
  quantite,
  telephoneLisible,
} from '../commun/format';
import { Icone } from '../commun/Icone';
import { Identite } from '../commun/Identite';
import { ListeDetail } from '../commun/ListeDetail';
import { Pastille, PastilleStatut } from '../commun/Pastille';
import { useSuspension } from '../commun/suspension';

type Filtre = StatutSignalement | 'TOUS';

/** Bas de la liste : [un, plusieurs] pour chaque filtre. */
const NOMS: Record<Filtre, [string, string]> = {
  OUVERT: ['signalement ouvert', 'signalements ouverts'],
  TRAITE: ['signalement traité', 'signalements traités'],
  CLASSE: ['signalement classé sans suite', 'signalements classés sans suite'],
  TOUS: ['signalement', 'signalements'],
};

/**
 * EF-31 (D9 a) : le support lit le signalement et l'historique de la course, puis le traite
 * (suite donnée, par exemple une suspension) ou le classe sans suite. Le back-office garde
 * qui l'a traité et quand. Compteurs calculés par l'API : la liste s'arrête à 200.
 */
export function PageSignalements() {
  const api = useApi();
  const qc = useQueryClient();
  const [statut, setStatut] = useState<Filtre>('OUVERT');
  const q = useQuery({
    queryKey: ['signalements', statut],
    queryFn: ({ signal }) =>
      api.get<Signalement[]>(
        `/admin/signalements${statut === 'TOUS' ? '' : `?statut=${statut}`}`,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  const compteurs = useQuery({
    queryKey: ['signalements', 'compteurs'],
    queryFn: () => api.get<CompteursSignalements>('/admin/signalements/compteurs'),
  });
  const traiter = useMutation({
    mutationFn: (v: { id: string; statut: StatutSignalement }) =>
      api.patch(`/admin/signalements/${v.id}`, { statut: v.statut }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['signalements'] }),
  });
  const suspension = useSuspension();
  const n = compteurs.data;
  const total = n && (statut === 'TOUS' ? n.total : n[statut]);
  const affiches = q.data?.length ?? 0;

  return (
    <section>
      <EnTetePage titre="Signalements">
        Lire le signalement et l'historique de la course, puis donner une suite.
      </EnTetePage>
      <div className="filtres">
        <FiltreSegments
          libelle="Statut du signalement"
          valeur={statut}
          surChoix={setStatut}
          segments={[
            { valeur: 'OUVERT', libelle: 'Ouverts', nombre: n?.OUVERT },
            { valeur: 'TRAITE', libelle: 'Traités', nombre: n?.TRAITE },
            { valeur: 'CLASSE', libelle: 'Classés sans suite', nombre: n?.CLASSE },
            { valeur: 'TOUS', libelle: 'Tous', nombre: n?.total },
          ]}
        />
      </div>
      <ErreurAction erreur={traiter.error ?? suspension.erreur} />
      {suspension.fenetre}
      <Etat requete={q}>
        {affiches === 0 ? (
          <Vide titre="Aucun signalement." />
        ) : (
          <ListeDetail
            libelle="Liste des signalements"
            groupes={[{ cle: 'tous', elements: q.data ?? [] }]}
            cle={(s) => s.id}
            nomDetail={() => 'Signalement choisi'}
            pied={
              total !== undefined && total > affiches
                ? `Les ${affiches} plus récents sur ${quantite(total, ...NOMS[statut])}`
                : quantite(affiches, ...NOMS[statut])
            }
            ligne={(s) => (
              <>
                <span className="texte">
                  <strong>{LIBELLES_MOTIF[s.motif] ?? s.motif}</strong>
                  <small>
                    {nomComplet(s.auteur) || telephoneLisible(s.auteur.telephone)},{' '}
                    {jourEtHeure(s.creeLe, true)}
                  </small>
                </span>
                <PastilleStatut statut={s.statut} />
              </>
            )}
            detail={(s) => (
              <>
                <header className="titre-detail">
                  <div>
                    <h2>{LIBELLES_MOTIF[s.motif] ?? s.motif}</h2>
                    <p className="discret">
                      Reçu le {jourEtHeure(s.creeLe)}
                      {s.traiteLe && (
                        <>
                          <br />
                          {LIBELLES_STATUT[s.statut]} le {jourEtHeure(s.traiteLe)} par{' '}
                          {s.traitePar ? telephoneLisible(s.traitePar) : 'un compte supprimé'}
                        </>
                      )}
                    </p>
                  </div>
                  <PastilleStatut statut={s.statut} />
                </header>
                <div className="personnes">
                  <div>
                    <small>Client</small>
                    <Identite personne={s.auteur} />
                    {s.auteur.suspendu && <Pastille ton="refus">Client suspendu</Pastille>}
                  </div>
                  <div>
                    <small>Chauffeur</small>
                    <Identite personne={s.chauffeur} />
                    {s.chauffeur.suspendu && <Pastille ton="refus">Chauffeur suspendu</Pastille>}
                  </div>
                </div>
                <h3>Historique de la course</h3>
                {s.reservationId ? (
                  <Historique reservationId={s.reservationId} signaleLe={s.creeLe} />
                ) : (
                  <p className="discret">Ce signalement n'est lié à aucune course.</p>
                )}
                <div className="actions pied-detail">
                  {s.statut === 'OUVERT' ? (
                    <>
                      <button
                        type="button"
                        disabled={traiter.isPending}
                        onClick={() => traiter.mutate({ id: s.id, statut: 'TRAITE' })}
                      >
                        <Icone nom="valide" />
                        Marquer traité
                      </button>
                      <button
                        type="button"
                        className="secondaire"
                        disabled={traiter.isPending}
                        onClick={() => traiter.mutate({ id: s.id, statut: 'CLASSE' })}
                      >
                        Classer sans suite
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="secondaire"
                      disabled={traiter.isPending}
                      onClick={() => traiter.mutate({ id: s.id, statut: 'OUVERT' })}
                    >
                      Rouvrir
                    </button>
                  )}
                  {s.chauffeur.suspendu ? (
                    <button
                      type="button"
                      className="secondaire a-droite"
                      disabled={suspension.enCours}
                      onClick={() => suspension.reactiver(s.chauffeur.id)}
                    >
                      Réactiver le chauffeur
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="danger a-droite"
                      onClick={() => suspension.suspendre({ ...s.chauffeur, role: 'CHAUFFEUR' })}
                    >
                      Suspendre le chauffeur
                    </button>
                  )}
                </div>
              </>
            )}
          />
        )}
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

const heureMinute = (iso: string) => new Date(iso).toISOString().slice(11, 16);

/**
 * Transitions de la réservation (GET /reservations/:id, ouvert au support depuis 4C), puis le
 * signalement. La date n'est répétée que si elle change par rapport à la ligne précédente.
 */
function Historique({ reservationId, signaleLe }: { reservationId: string; signaleLe: string }) {
  const api = useApi();
  const q = useQuery({
    queryKey: ['reservation', reservationId],
    queryFn: () => api.get<ReservationDetail>(`/reservations/${reservationId}`),
  });
  return (
    <Etat requete={q}>
      {q.data && (
        <>
          <p className="discret">
            Taxi n° {q.data.numeroTaxi}, {q.data.ligneNom}, {quantite(q.data.nbPlaces, 'place')}, le{' '}
            {jour(q.data.demandeeLe)}
          </p>
          <ol className="chronologie" aria-label="Historique de la course">
            {[
              ...q.data.transitions.map((t) => ({
                le: t.horodatage,
                nom: LIBELLES_ETAT[t.vers] ?? t.vers,
                par: LIBELLES_ACTEUR[t.acteur] ?? 'système',
              })),
              { le: signaleLe, nom: 'Signalement', par: 'client' },
            ].map((e, i, tous) => (
              <li key={i} className={i === tous.length - 1 ? 'signalement' : undefined}>
                <time dateTime={e.le}>
                  {jour(e.le) !== jour(tous[i - 1]?.le ?? q.data.demandeeLe) && `${jour(e.le)} `}
                  {heureMinute(e.le)}
                </time>{' '}
                <span>
                  <strong>{e.nom}</strong> <span className="discret">par le {e.par}</span>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </Etat>
  );
}
