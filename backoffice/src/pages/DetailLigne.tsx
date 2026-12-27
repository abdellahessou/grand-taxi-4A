import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ErreurApi } from '../api/client';
import type { ChangementTarif, LigneDetail } from '../api/types';
import { useApi } from '../auth/session';
import { Confirmation } from '../commun/Confirmation';
import { Chargement, Etat, ErreurAction } from '../commun/Etat';
import { dateHeure, nombre, telephoneLisible } from '../commun/format';
import { Icone } from '../commun/Icone';
import { Tableau } from '../commun/Tableau';
import { ServicesOuverts } from './ServicesOuverts';

// Leaflet n'est chargé qu'à l'ouverture d'une ligne.
const CarteLigne = lazy(() => import('./CarteLigne').then((m) => ({ default: m.CarteLigne })));

const dh = (v: number | null) => (v === null ? '—' : `${v} DH`);

/**
 * 6-B : fiche d'une ligne dans le back-office (ADMIN). Renommage de la ligne et de ses arrêts,
 * tarifs de jour et de nuit avec leur historique (EF-72), export GeoJSON (P2), lien vers les
 * statistiques filtrées, désactivation (409 s'il reste des services ouverts) et suppression
 * d'une ligne jamais utilisée (sinon l'écran propose de la désactiver). Désactiver et supprimer
 * demandent une confirmation.
 */
export function DetailLigne({ id }: { id: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [renommage, setRenommage] = useState(false);
  const boutonRenommer = useRef<HTMLButtonElement>(null);
  const detail = useQuery({ queryKey: ['ligne', id], queryFn: () => api.get<LigneDetail>(`/lignes/${id}`) });
  const historique = useQuery({
    queryKey: ['tarifs', id],
    queryFn: () => api.get<ChangementTarif[]>(`/admin/lignes/${id}/tarifs`),
  });
  const rafraichir = () => {
    for (const cle of [['lignes'], ['villes'], ['ligne', id], ['tarifs', id]]) {
      void qc.invalidateQueries({ queryKey: cle });
    }
  };
  const l = detail.data;

  return (
    <Etat requete={detail}>
      {l && (
        <div className="fiche-ligne">
          <header className="titre-detail">
            <div>
              <h2>{l.nom}</h2>
              <p className="discret">
                {l.sens === 'ALLER' ? 'Aller' : 'Retour'} · {l.ville} · {l.active ? 'Active' : 'Inactive'}
              </p>
              <p className="liens">
                <Link to={`/statistiques?ligneId=${id}`}>Voir les statistiques de cette ligne</Link>
                <BoutonGeojson id={id} nom={l.nom} />
              </p>
            </div>
            <div className="actions">
              <button
                ref={boutonRenommer}
                type="button"
                className="secondaire"
                aria-expanded={renommage}
                onClick={() => setRenommage(!renommage)}
              >
                Renommer
              </button>
              <Activation ligne={l} onFait={rafraichir} />
            </div>
          </header>
          {renommage && (
            <Renommage
              ligne={l}
              onFait={rafraichir}
              fermer={() => {
                setRenommage(false);
                boutonRenommer.current?.focus();
              }}
            />
          )}
          <Suspense fallback={<Chargement texte="Chargement de la carte…" />}>
            <CarteLigne ligne={l} />
          </Suspense>
          <div className="deux-colonnes">
            <Tarifs ligne={l} onFait={rafraichir} />
            <Arrets ligne={l} onFait={rafraichir} />
          </div>
          <Etat requete={historique}>
            <HistoriqueTarifs changements={historique.data ?? []} />
          </Etat>
          <Suppression ligne={l} onDesactivee={rafraichir} />
          {l.modification?.le && (
            <p className="discret">
              Dernière modification le {dateHeure(l.modification.le)} par{' '}
              {l.modification.par ? telephoneLisible(l.modification.par) : 'un compte supprimé'}
            </p>
          )}
        </div>
      )}
    </Etat>
  );
}

function Renommage({
  ligne,
  onFait,
  fermer,
}: {
  ligne: LigneDetail;
  onFait: () => void;
  fermer: () => void;
}) {
  const api = useApi();
  const [nom, setNom] = useState(ligne.nom);
  const m = useMutation({
    mutationFn: () => api.patch(`/admin/lignes/${ligne.id}`, { nom: nom.trim() }),
    onSuccess: () => {
      onFait();
      fermer();
    },
  });
  const valide = nom.trim().length >= 3 && nom.trim() !== ligne.nom;
  return (
    <form
      className="renommage"
      aria-label="Renommer la ligne"
      onSubmit={(e) => {
        e.preventDefault();
        if (valide) m.mutate();
      }}
    >
      <label>
        Nom
        <input autoFocus value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} />
      </label>
      <div className="actions">
        <button type="submit" disabled={!valide || m.isPending}>
          Renommer
        </button>
        <button type="button" className="secondaire" onClick={fermer}>
          Annuler
        </button>
      </div>
      <p className="discret">
        L'import GeoJSON reconnaît une ligne par son nom : réimporter l'ancien fichier après un
        renommage créerait une seconde ligne.
      </p>
      <ErreurAction erreur={m.error} />
    </form>
  );
}

function Tarifs({ ligne, onFait }: { ligne: LigneDetail; onFait: () => void }) {
  const api = useApi();
  const [jour, setJour] = useState(String(ligne.tarifDh));
  const [avecNuit, setAvecNuit] = useState(ligne.tarifNuitDh !== null);
  const [nuit, setNuit] = useState(ligne.tarifNuitDh === null ? '' : String(ligne.tarifNuitDh));
  const [message, setMessage] = useState<string | null>(null);
  const lire = (v: string) => (/^\d{1,3}([.,]\d{1,2})?$/.test(v.trim()) ? Number(v.replace(',', '.')) : NaN);
  const j = lire(jour);
  const n = avecNuit ? lire(nuit) : null;
  const valide = j > 0 && (n === null || n > 0);
  const m = useMutation({
    mutationFn: () =>
      api.put<{ change: boolean }>(`/admin/lignes/${ligne.id}/tarifs`, { tarifDh: j, tarifNuitDh: n }),
    onSuccess: (r) => {
      setMessage(r.change ? 'Tarifs enregistrés' : 'Aucun changement');
      onFait();
    },
  });

  function envoyer(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (valide) m.mutate();
  }

  return (
    <form className="tarifs" aria-label="Tarifs" onSubmit={envoyer}>
      <h3>Tarifs par place</h3>
      <p className="discret">Un changement ne touche pas les courses déjà demandées.</p>
      <div className="champs">
        <label>
          Jour (DH)
          <input inputMode="decimal" value={jour} aria-invalid={!(j > 0)} onChange={(e) => setJour(e.target.value)} />
        </label>
        {avecNuit && (
          <label>
            Nuit (DH)
            <input
              inputMode="decimal"
              value={nuit}
              aria-invalid={n !== null && !(n > 0)}
              onChange={(e) => setNuit(e.target.value)}
            />
          </label>
        )}
      </div>
      <label className="case">
        <input type="checkbox" checked={avecNuit} onChange={(e) => setAvecNuit(e.target.checked)} />
        Tarif de nuit
      </label>
      <p className="discret">
        De 20 h à 6 h, heure UTC (hypothèse HR-18, à faire valider).
      </p>
      {n !== null && n > 0 && j > 0 && n < j && (
        <p className="erreur">Attention : le tarif de nuit est plus bas que celui de jour.</p>
      )}
      <button type="submit" disabled={!valide || m.isPending}>
        Enregistrer les tarifs
      </button>
      {message && <p role="status">{message}</p>}
      <ErreurAction erreur={m.error} />
    </form>
  );
}

function HistoriqueTarifs({ changements }: { changements: ChangementTarif[] }) {
  return changements.length === 0 ? (
    <p className="discret">Aucun changement de tarif enregistré.</p>
  ) : (
    <Tableau titre="Historique des tarifs" aria-label="Historique des tarifs">
      <thead>
        <tr>
          <th scope="col">Date</th>
          <th scope="col">Jour</th>
          <th scope="col">Nuit</th>
          <th scope="col">Par</th>
        </tr>
      </thead>
      <tbody>
        {changements.map((c) => (
          <tr key={c.id}>
            <th scope="row">{dateHeure(c.modifieLe)}</th>
            <td data-libelle="Jour">
              {dh(c.ancienJourDh)} → {dh(c.nouveauJourDh)}
            </td>
            <td data-libelle="Nuit">
              {dh(c.ancienNuitDh)} → {dh(c.nouveauNuitDh)}
            </td>
            <td data-libelle="Par">
              {c.modifiePar ? telephoneLisible(c.modifiePar) : 'script ou compte supprimé'}
            </td>
          </tr>
        ))}
      </tbody>
    </Tableau>
  );
}

function Arrets({ ligne, onFait }: { ligne: LigneDetail; onFait: () => void }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  return (
    <div>
      <h3>Arrêts</h3>
      <ol className="arrets" aria-label="Arrêts">
        {ligne.arrets.map((a) => (
          <li key={a.id}>
            <span className="numero" aria-hidden="true">
              {a.ordre}
            </span>
            {ouvert === a.id ? (
              <RenommageArret arret={a} onFait={onFait} fermer={() => setOuvert(null)} />
            ) : (
              <>
                <span className="nom">{a.nom}</span>
                {a.abscisseM !== undefined && <span className="discret">{nombre(a.abscisseM, 0)} m</span>}
                <button
                  type="button"
                  className="discret icone-seule"
                  aria-label={`Renommer l'arrêt ${a.ordre}, ${a.nom}`}
                  onClick={() => setOuvert(a.id)}
                >
                  <Icone nom="crayon" />
                </button>
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function RenommageArret({
  arret,
  onFait,
  fermer,
}: {
  arret: LigneDetail['arrets'][number];
  onFait: () => void;
  fermer: () => void;
}) {
  const api = useApi();
  const [nom, setNom] = useState(arret.nom);
  const m = useMutation({
    mutationFn: () => api.patch(`/admin/arrets/${arret.id}`, { nom: nom.trim() }),
    onSuccess: () => {
      onFait();
      fermer();
    },
  });
  const valide = nom.trim().length >= 2 && nom.trim() !== arret.nom;
  return (
    <form
      aria-label={`Renommer l'arrêt ${arret.ordre}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (valide) m.mutate();
      }}
    >
      <input
        autoFocus
        aria-label={`Nom de l'arrêt ${arret.ordre}`}
        value={nom}
        maxLength={120}
        onChange={(e) => setNom(e.target.value)}
      />
      <button type="submit" disabled={!valide || m.isPending}>
        Renommer
      </button>
      <button type="button" className="secondaire" onClick={fermer}>
        Annuler
      </button>
      <ErreurAction erreur={m.error} />
    </form>
  );
}

function Activation({ ligne, onFait }: { ligne: LigneDetail; onFait: () => void }) {
  const api = useApi();
  const [confirmation, setConfirmation] = useState(false);
  const activer = useMutation({
    mutationFn: (active: boolean) => api.patch(`/admin/lignes/${ligne.id}`, { active }),
    onSuccess: () => {
      setConfirmation(false);
      onFait();
    },
  });
  if (!ligne.active) {
    return (
      <>
        <button
          type="button"
          className="secondaire"
          disabled={activer.isPending}
          onClick={() => activer.mutate(true)}
        >
          Réactiver
        </button>
        <ErreurAction erreur={activer.error} />
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        className="danger"
        onClick={() => {
          activer.reset();
          setConfirmation(true);
        }}
      >
        Désactiver
      </button>
      {confirmation && (
        <Confirmation
          titre="Désactiver cette ligne ?"
          texte={`« ${ligne.nom} » ne sera plus proposée aux clients ni aux chauffeurs. Son historique est gardé. Une ligne qui a des services ouverts ne peut pas être désactivée.`}
          action="Désactiver la ligne"
          enCours={activer.isPending}
          surConfirmer={() => activer.mutate(false)}
          surFermer={() => setConfirmation(false)}
        >
          <ServicesOuverts erreur={activer.error} />
        </Confirmation>
      )}
    </>
  );
}

function Suppression({ ligne, onDesactivee }: { ligne: LigneDetail; onDesactivee: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const [saisie, setSaisie] = useState<string | null>(null);
  const supprimer = useMutation({
    mutationFn: () => api.supprimer(`/admin/lignes/${ligne.id}`),
    // La liste d'abord : la fiche disparaît avec la ligne, sans redemander une ligne supprimée.
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['lignes'] }),
        qc.invalidateQueries({ queryKey: ['villes'] }),
      ]),
  });
  const desactiver = useMutation({
    mutationFn: () => api.patch(`/admin/lignes/${ligne.id}`, { active: false }),
    onSuccess: () => {
      setSaisie(null);
      onDesactivee();
    },
  });
  const refus = supprimer.error instanceof ErreurApi ? supprimer.error : null;
  const utilisee = refus?.code === 'LIGNE_UTILISEE';

  return (
    <div className="suppression">
      <p className="discret">
        Une ligne qui a déjà servi ne peut pas être supprimée, seulement désactivée.
      </p>
      <button
        type="button"
        className="danger"
        onClick={() => {
          supprimer.reset();
          desactiver.reset();
          setSaisie('');
        }}
      >
        Supprimer la ligne
      </button>
      {saisie !== null && (
        <Confirmation
          titre="Supprimer cette ligne ?"
          texte={`« ${ligne.nom} », ses arrêts et ses tarifs seront effacés. Cette action est définitive.`}
          action="Supprimer définitivement"
          bloquee={saisie !== ligne.nom || utilisee}
          enCours={supprimer.isPending || desactiver.isPending}
          erreur={utilisee ? null : supprimer.error}
          surConfirmer={() => supprimer.mutate()}
          surFermer={() => setSaisie(null)}
        >
          <label className="retaper">
            Retapez « {ligne.nom} » pour confirmer
            <input value={saisie} onChange={(e) => setSaisie(e.target.value)} />
          </label>
          {utilisee && (
            <>
              <p role="alert" className="erreur">
                Cette ligne a déjà été utilisée ({String(refus?.corps?.services ?? '?')} service(s)) :
                elle ne peut pas être supprimée.
              </p>
              {ligne.active && (
                <button
                  type="button"
                  className="secondaire"
                  disabled={desactiver.isPending}
                  onClick={() => desactiver.mutate()}
                >
                  La désactiver à la place
                </button>
              )}
            </>
          )}
          <ServicesOuverts erreur={desactiver.error} />
        </Confirmation>
      )}
    </div>
  );
}

/** P2 : télécharge la ligne au format de l'import, pour la garder avant une modification. */
function BoutonGeojson({ id, nom }: { id: string; nom: string }) {
  const api = useApi();
  const [erreur, setErreur] = useState<Error | null>(null);
  async function telecharger() {
    setErreur(null);
    try {
      const g = await api.get<unknown>(`/admin/lignes/${id}/geojson`);
      const url = URL.createObjectURL(new Blob([JSON.stringify(g, null, 2)], { type: 'application/geo+json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${nom.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase()}.geojson`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErreur(err as Error);
    }
  }
  return (
    <>
      <button type="button" className="lien" onClick={() => void telecharger()}>
        Télécharger le GeoJSON
      </button>
      <ErreurAction erreur={erreur} />
    </>
  );
}
