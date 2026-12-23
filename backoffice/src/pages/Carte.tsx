import { useQueries, useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { CarteEnDirect, LigneDetail, LigneResume, TaxiCarte } from '../api/types';
import { useApi } from '../auth/session';
import { duree, heure } from '../commun/format';
import { CarteTaxis } from './CarteTaxis';
import { APPARENCES, compter, ORDRE_LEGENDE, precision } from './etats-taxi';

/** Cadence d'interrogation : celle de l'envoi des positions par l'app chauffeur en mouvement. */
export const INTERVALLE_MS = 5_000;
/** Une requête restée sans réponse est abandonnée : la suivante peut alors partir. */
export const ABANDON_MS = 15_000;

/**
 * EF-70 (6-D) : tous les taxis en service, pour l'ADMIN. Interrogation régulière de l'API
 * (D1 a), avec react-query :
 * - onglet caché : plus aucune requête (refetchIntervalInBackground: false), et un relevé
 *   immédiat au retour ;
 * - requête encore en cours : react-query n'en lance pas une deuxième ;
 * - échec : le dernier relevé reste affiché en gris avec son heure, et l'essai suivant part tout
 *   seul. networkMode 'always' : hors ligne, la requête échoue et se voit, au lieu d'attendre.
 */
export function PageCarte() {
  const api = useApi();
  const [ligneId, setLigneId] = useState('');
  const [choisi, setChoisi] = useState<string | null>(null);

  const releve = useQuery({
    queryKey: ['carte-taxis'],
    queryFn: () => api.get<CarteEnDirect>('/admin/taxis', AbortSignal.timeout(ABANDON_MS)),
    refetchInterval: INTERVALLE_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    networkMode: 'always',
  });
  const lignes = useQuery({
    queryKey: ['lignes'],
    queryFn: () => api.get<LigneResume[]>('/lignes'),
  });
  const actives = useMemo(() => (lignes.data ?? []).filter((l) => l.active), [lignes.data]);
  const traces = useQueries({
    queries: actives.map((l) => ({
      queryKey: ['ligne', l.id],
      queryFn: () => api.get<LigneDetail>(`/lignes/${l.id}`),
      staleTime: Infinity,
    })),
    combine: (rs) => ({
      lignes: rs.flatMap((r) => (r.data ? [r.data] : [])),
      erreur: rs.some((r) => r.isError),
      enCours: rs.some((r) => r.isFetching),
      relancer: () => rs.filter((r) => r.isError).forEach((r) => void r.refetch()),
    }),
  });

  const taxis = useMemo(
    () => (releve.data?.taxis ?? []).filter((t) => !ligneId || t.ligneId === ligneId),
    [releve.data, ligneId],
  );
  const montrees = useMemo(
    () => traces.lignes.filter((l) => !ligneId || l.id === ligneId),
    [traces.lignes, ligneId],
  );
  const choisir = useCallback((id: string) => setChoisi(id), []);

  const { data } = releve;
  const perdue = releve.isError || (!data && releve.errorUpdateCount > 0);
  const sansPosition = taxis.filter((t) => !t.position);
  const nombres = compter(taxis);

  return (
    <section>
      <h1>Carte en direct</h1>
      <div className="filtres">
        <label>
          Ligne
          <select value={ligneId} onChange={(e) => setLigneId(e.target.value)}>
            <option value="">Toutes les lignes</option>
            {actives.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nom}
              </option>
            ))}
          </select>
        </label>
        {data && !perdue && (
          <p className="discret">
            {taxis.length} taxi(s) en service · relevé de {heure(data.releveLe)}
          </p>
        )}
      </div>
      {perdue && (
        <p role="alert" className="connexion-perdue">
          <strong>Connexion perdue.</strong>{' '}
          {data
            ? `Dernières positions connues, relevées à ${heure(data.releveLe)}.`
            : 'Aucun relevé reçu.'}{' '}
          Nouvel essai automatique toutes les {INTERVALLE_MS / 1000} s.
          {releve.error && <span className="discret"> ({releve.error.message})</span>}
        </p>
      )}
      {(lignes.isError || traces.erreur) &&
        (lignes.isFetching || traces.enCours ? (
          <p className="discret">Chargement des lignes…</p>
        ) : (
          <div role="alert" className="erreur">
            <p>Le tracé d'au moins une ligne n'a pas pu être chargé.</p>
            <button
              type="button"
              onClick={() => (lignes.isError ? void lignes.refetch() : traces.relancer())}
            >
              Réessayer
            </button>
          </div>
        ))}
      {!data && !perdue && <p className="discret">Chargement…</p>}
      {data && taxis.length === 0 && (
        <p role="status">
          {ligneId ? 'Aucun taxi en service sur cette ligne.' : 'Aucun taxi en service.'}
        </p>
      )}
      <div className={`carte-direct${perdue ? ' perdue' : ''}`}>
        <CarteTaxis lignes={montrees} taxis={taxis} choisi={choisi} surChoix={choisir} />
        <aside>
          {choisi && data && (
            <FicheTaxi
              taxi={data.taxis.find((t) => t.serviceId === choisi)}
              releve={data}
              fermer={() => setChoisi(null)}
            />
          )}
          <h2>États</h2>
          <ul className="legende" aria-label="Légende et nombre de taxis par état">
            {ORDRE_LEGENDE.map((e) => {
              const a = APPARENCES[e];
              const p = data && precision(e, data.seuils);
              return (
                <li key={e}>
                  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                    <path d={a.forme} fill={a.couleur} />
                    <text
                      x="12"
                      y={e === 'EN_DEVIATION' ? 19 : 16.5}
                      textAnchor="middle"
                      fill="#fff"
                      fontSize="12"
                      fontWeight="700"
                    >
                      {a.lettre}
                    </text>
                  </svg>
                  <span>
                    {a.libelle}
                    {p && <small>{p}</small>}
                  </span>
                  <span className="nombre">{data ? nombres[e] : '—'}</span>
                </li>
              );
            })}
          </ul>
          {sansPosition.length > 0 && (
            <>
              <h2>Sans position ({sansPosition.length})</h2>
              <p className="discret">En service, mais impossibles à placer sur la carte.</p>
              <ul aria-label="Taxis sans position">
                {sansPosition.map((t) => (
                  <li key={t.serviceId}>
                    <button type="button" className="lien" onClick={() => setChoisi(t.serviceId)}>
                      Taxi n° {t.numeroTaxi}
                    </button>{' '}
                    · {t.ligneNom}
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}

/** Fiche d'un taxi (D3 a) : rien sur le chauffeur ; son dossier reste dans la page Chauffeurs. */
function FicheTaxi({
  taxi,
  releve,
  fermer,
}: {
  taxi: TaxiCarte | undefined;
  releve: CarteEnDirect;
  fermer: () => void;
}) {
  return (
    <section className="carte fiche-taxi" aria-label="Fiche du taxi">
      <header>
        <h2>{taxi ? `Taxi n° ${taxi.numeroTaxi}` : 'Taxi'}</h2>
        <button type="button" className="lien" onClick={fermer}>
          Fermer
        </button>
      </header>
      {!taxi ? (
        <p role="status">Ce taxi n'est plus en service.</p>
      ) : (
        <>
          <dl>
            <dt>Ligne</dt>
            <dd>{taxi.ligneNom}</dd>
            <dt>Places libres</dt>
            <dd>
              {taxi.placesLibres} sur {taxi.capacite}
            </dd>
            <dt>État</dt>
            <dd>{taxi.etats.map((e) => APPARENCES[e].libelle).join(' · ')}</dd>
            <dt>Position</dt>
            <dd>
              {taxi.agePositionS === null
                ? 'aucune reçue'
                : `reçue il y a ${duree(taxi.agePositionS)} (relevé de ${heure(releve.releveLe)})`}
            </dd>
          </dl>
          {taxi.retireDeLaRecherche && (
            <p className="discret">
              {taxi.agePositionS === null
                ? "Tant qu'il n'envoie pas de position, ce taxi n'est pas proposé aux clients."
                : `Sans position depuis ${releve.seuils.retraitS} s ou plus, ce taxi n'est plus proposé aux clients.`}
            </p>
          )}
          <Link to="/chauffeurs">Dossiers des chauffeurs</Link>
        </>
      )}
    </section>
  );
}
