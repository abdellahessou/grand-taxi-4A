import { useQueries, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { CarteEnDirect, EtatCarte, LigneDetail, LigneResume, TaxiCarte } from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Chargement, Echec } from '../commun/Etat';
import { duree, heure, quantite } from '../commun/format';
import { Icone } from '../commun/Icone';
import { CarteTaxis } from './CarteTaxis';
import { APPARENCES, compter, ORDRE_LEGENDE, parPriorite, precision } from './etats-taxi';

/** Cadence d'interrogation : celle de l'envoi des positions par l'app chauffeur en mouvement. */
export const INTERVALLE_MS = 5_000;
/** Une requête restée sans réponse est abandonnée : la suivante peut alors partir. */
export const ABANDON_MS = 15_000;
/** Taxis montrés dans « À surveiller d'abord ». */
const A_SURVEILLER = 6;

/**
 * EF-70 (6-D) : tous les taxis en service, pour l'ADMIN. Interrogation régulière de l'API
 * (D1 a), avec react-query :
 * - onglet caché : plus aucune requête (refetchIntervalInBackground: false), et un relevé
 *   immédiat au retour ;
 * - requête encore en cours : react-query n'en lance pas une deuxième ;
 * - échec : le dernier relevé reste affiché en gris avec son heure, et l'essai suivant part tout
 *   seul. networkMode 'always' : hors ligne, la requête échoue et se voit, au lieu d'attendre ;
 * - « Pause » arrête les relevés, pour lire la carte sans qu'elle bouge.
 */
export function PageCarte() {
  const api = useApi();
  const [ligneId, setLigneId] = useState('');
  const [choisi, setChoisi] = useState<string | null>(null);
  const [pause, setPause] = useState(false);

  const releve = useQuery({
    queryKey: ['carte-taxis'],
    queryFn: () => api.get<CarteEnDirect>('/admin/taxis', AbortSignal.timeout(ABANDON_MS)),
    refetchInterval: pause ? false : INTERVALLE_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: pause ? false : 'always',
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
      <EnTetePage
        titre="Carte en direct"
        actions={
          <>
            <select aria-label="Ligne" value={ligneId} onChange={(e) => setLigneId(e.target.value)}>
              <option value="">Toutes les lignes</option>
              {actives.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nom}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secondaire"
              onClick={() => {
                if (pause) void releve.refetch();
                setPause(!pause);
              }}
            >
              <Icone nom={pause ? 'lecture' : 'pause'} />
              {pause ? 'Reprendre' : 'Pause'}
            </button>
          </>
        }
      >
        {data &&
          !perdue &&
          `${quantite(taxis.length, 'taxi')} en service, relevé de ${heure(data.releveLe)}, ${
            pause ? 'actualisation en pause' : `actualisé toutes les ${INTERVALLE_MS / 1000} secondes`
          }.`}
      </EnTetePage>
      {perdue && (
        <p role="alert" className="connexion-perdue">
          <strong>Connexion perdue.</strong>{' '}
          {data
            ? `Dernières positions connues, relevées à ${heure(data.releveLe)}.`
            : 'Aucun relevé reçu.'}{' '}
          {pause
            ? 'Actualisation en pause.'
            : `Nouvel essai automatique toutes les ${INTERVALLE_MS / 1000} s.`}
          {releve.error && <span className="discret"> ({releve.error.message})</span>}
        </p>
      )}
      {(lignes.isError || traces.erreur) &&
        (lignes.isFetching || traces.enCours ? (
          <p className="discret">Chargement des lignes…</p>
        ) : (
          <Echec
            message="Le tracé d'au moins une ligne n'a pas pu être chargé."
            reessayer={() => (lignes.isError ? void lignes.refetch() : traces.relancer())}
          />
        ))}
      {!data && !perdue && <Chargement />}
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
          <section className="bloc">
            <h2>État des taxis</h2>
            <ul className="legende" aria-label="Légende et nombre de taxis par état">
              {ORDRE_LEGENDE.map((e) => {
                const p = data && precision(e, data.seuils);
                return (
                  <li key={e}>
                    <Marque etat={e} />
                    <span>
                      {APPARENCES[e].libelle}
                      {p && <small>{p}</small>}
                    </span>
                    <span className="nombre">{data ? nombres[e] : '—'}</span>
                  </li>
                );
              })}
            </ul>
          </section>
          {taxis.length > 0 && (
            <section className="surveiller">
              <h2>À surveiller d'abord</h2>
              {parPriorite(taxis)
                .slice(0, A_SURVEILLER)
                .map((t) => (
                  <button
                    key={t.serviceId}
                    type="button"
                    aria-pressed={t.serviceId === choisi}
                    onClick={() => setChoisi(t.serviceId)}
                  >
                    <Marque etat={t.etat} />
                    <span className="texte">
                      <strong>Taxi {t.numeroTaxi}</strong>
                      <small>
                        {t.ligneNom}
                        <span className="hors-ecran">, {APPARENCES[t.etat].libelle}</span>
                      </small>
                    </span>
                    <span className="places">{places(t)}</span>
                  </button>
                ))}
              <p className="pied">
                {quantite(Math.min(A_SURVEILLER, taxis.length), 'taxi')} sur {taxis.length}
              </p>
            </section>
          )}
          {sansPosition.length > 0 && (
            <section className="bloc">
              <h2>Sans position ({sansPosition.length})</h2>
              <p className="discret">En service, mais impossibles à placer sur la carte.</p>
              <ul className="sans-position" aria-label="Taxis sans position">
                {sansPosition.map((t) => (
                  <li key={t.serviceId}>
                    <button type="button" className="lien" onClick={() => setChoisi(t.serviceId)}>
                      Taxi n° {t.numeroTaxi}
                    </button>{' '}
                    · {t.ligneNom}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </section>
  );
}

/** Places d'un taxi dans la liste. Sans position à jour, le nombre de places n'est plus sûr. */
function places(t: TaxiCarte): string {
  if (t.etat === 'NON_A_JOUR') return 'inconnu';
  return t.placesLibres === 0 ? 'complet' : quantite(t.placesLibres, 'libre');
}

/** Forme et lettre d'un état, comme sur la carte. */
function Marque({ etat }: { etat: EtatCarte }) {
  const a = APPARENCES[etat];
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path d={a.forme} fill={a.couleur} />
      <text
        x="12"
        y={etat === 'EN_DEVIATION' ? 19 : 16.5}
        textAnchor="middle"
        fill="#fff"
        fontSize="12"
        fontWeight="700"
      >
        {a.lettre}
      </text>
    </svg>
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
  const fiche = useRef<HTMLElement>(null);
  const id = taxi?.serviceId;
  // Sur téléphone, la fiche est sous la carte : on l'amène à l'écran quand un taxi est choisi.
  useEffect(() => {
    if (id) fiche.current?.scrollIntoView?.({ block: 'nearest' });
  }, [id]);
  return (
    <section ref={fiche} className="carte fiche-taxi" aria-label="Fiche du taxi">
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
