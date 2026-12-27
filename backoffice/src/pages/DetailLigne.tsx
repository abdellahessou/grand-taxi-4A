import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ErreurApi } from '../api/client';
import type { ChangementTarif, LigneDetail } from '../api/types';
import { useApi } from '../auth/session';
import { Chargement, Etat, ErreurAction } from '../commun/Etat';
import { dateHeure } from '../commun/format';
import { Pastille } from '../commun/Pastille';
import { Tableau } from '../commun/Tableau';
import { ServicesOuverts } from './ServicesOuverts';

// Leaflet n'est chargé qu'à l'ouverture d'une ligne.
const CarteLigne = lazy(() => import('./CarteLigne').then((m) => ({ default: m.CarteLigne })));

const dh = (v: number | null) => (v === null ? '—' : `${v} DH`);

/**
 * 6-B : fiche d'une ligne dans le back-office (ADMIN). Renommage de la ligne et de ses arrêts,
 * tarifs de jour et de nuit avec leur historique (EF-72), export GeoJSON (P2), lien vers les
 * statistiques filtrées, désactivation (409 s'il reste des services ouverts) et suppression
 * d'une ligne jamais utilisée (sinon l'écran propose de la désactiver).
 */
export function DetailLigne({ id, onSupprimee }: { id: string; onSupprimee: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ['ligne', id], queryFn: () => api.get<LigneDetail>(`/lignes/${id}`) });
  const historique = useQuery({
    queryKey: ['tarifs', id],
    queryFn: () => api.get<ChangementTarif[]>(`/admin/lignes/${id}/tarifs`),
  });
  const rafraichir = () => {
    void qc.invalidateQueries({ queryKey: ['lignes'] });
    void qc.invalidateQueries({ queryKey: ['villes'] });
    void qc.invalidateQueries({ queryKey: ['ligne', id] });
    void qc.invalidateQueries({ queryKey: ['tarifs', id] });
  };

  return (
    <Etat requete={detail}>
      {detail.data && (
        <div className="carte fiche-ligne">
          <header>
            <h2>
              {detail.data.nom} · {detail.data.sens === 'ALLER' ? 'Aller' : 'Retour'} · {detail.data.ville}
            </h2>
            <Pastille ton={detail.data.active ? 'succes' : 'neutre'}>
              {detail.data.active ? 'Active' : 'Inactive'}
            </Pastille>
          </header>
          {detail.data.modification?.le && (
            <p className="discret">
              Dernière modification le {dateHeure(detail.data.modification.le)} par{' '}
              {detail.data.modification.par ?? 'un compte supprimé'}
            </p>
          )}
          <p className="actions">
            <Link to={`/statistiques?ligneId=${id}`}>Statistiques de cette ligne</Link>
            <BoutonGeojson id={id} nom={detail.data.nom} />
          </p>
          <Renommage ligne={detail.data} onFait={rafraichir} />
          <Tarifs ligne={detail.data} onFait={rafraichir} />
          <Etat requete={historique}>
            <HistoriqueTarifs changements={historique.data ?? []} />
          </Etat>
          <Arrets ligne={detail.data} onFait={rafraichir} />
          <ActivationSuppression ligne={detail.data} onFait={rafraichir} onSupprimee={onSupprimee} />
          <Suspense fallback={<Chargement texte="Chargement de la carte…" />}>
            <CarteLigne ligne={detail.data} />
          </Suspense>
        </div>
      )}
    </Etat>
  );
}

function Renommage({ ligne, onFait }: { ligne: LigneDetail; onFait: () => void }) {
  const api = useApi();
  const [nom, setNom] = useState(ligne.nom);
  const m = useMutation({
    mutationFn: () => api.patch(`/admin/lignes/${ligne.id}`, { nom: nom.trim() }),
    onSuccess: onFait,
  });
  const valide = nom.trim().length >= 3 && nom.trim() !== ligne.nom;
  return (
    <form
      className="formulaire"
      aria-label="Renommer la ligne"
      onSubmit={(e) => {
        e.preventDefault();
        if (valide) m.mutate();
      }}
    >
      <fieldset>
        <legend>Nom de la ligne</legend>
        <label>
          Nom
          <input value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} />
        </label>
        <button type="submit" disabled={!valide || m.isPending}>
          Renommer
        </button>
        <p className="discret">
          L'import GeoJSON reconnaît une ligne par son nom : réimporter l'ancien fichier après un
          renommage créerait une seconde ligne.
        </p>
      </fieldset>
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
    <form className="formulaire" aria-label="Tarifs" onSubmit={envoyer}>
      <fieldset>
        <legend>Tarifs par place (EF-72)</legend>
        <label>
          Jour (DH)
          <input inputMode="decimal" value={jour} aria-invalid={!(j > 0)} onChange={(e) => setJour(e.target.value)} />
        </label>
        <label className="case">
          <input type="checkbox" checked={avecNuit} onChange={(e) => setAvecNuit(e.target.checked)} />
          Tarif de nuit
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
        <button type="submit" disabled={!valide || m.isPending}>
          Enregistrer les tarifs
        </button>
        <p className="discret">
          Le tarif de nuit s'applique de 20 h à 6 h (heure UTC, hypothèse HR-18 à faire valider). Une
          réservation garde le tarif en vigueur à sa création.
        </p>
        {n !== null && n > 0 && j > 0 && n < j && (
          <p className="erreur">Attention : le tarif de nuit est plus bas que celui de jour.</p>
        )}
      </fieldset>
      {message && <p role="status">{message}</p>}
      <ErreurAction erreur={m.error} />
    </form>
  );
}

function HistoriqueTarifs({ changements }: { changements: ChangementTarif[] }) {
  if (changements.length === 0) return <p className="discret">Aucun changement de tarif enregistré.</p>;
  return (
    <Tableau aria-label="Historique des tarifs">
      <thead>
        <tr>
          <th>Date</th>
          <th>Par</th>
          <th>Jour</th>
          <th>Nuit</th>
        </tr>
      </thead>
      <tbody>
        {changements.map((c) => (
          <tr key={c.id}>
            <td data-libelle="Date">{dateHeure(c.modifieLe)}</td>
            <td data-libelle="Par">{c.modifiePar ?? 'script ou compte supprimé'}</td>
            <td data-libelle="Jour">
              {dh(c.ancienJourDh)} → {dh(c.nouveauJourDh)}
            </td>
            <td data-libelle="Nuit">
              {dh(c.ancienNuitDh)} → {dh(c.nouveauNuitDh)}
            </td>
          </tr>
        ))}
      </tbody>
    </Tableau>
  );
}

function Arrets({ ligne, onFait }: { ligne: LigneDetail; onFait: () => void }) {
  const api = useApi();
  const [noms, setNoms] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: (v: { id: string; nom: string }) => api.patch(`/admin/arrets/${v.id}`, { nom: v.nom }),
    onSuccess: (_, v) => {
      setNoms((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== v.id)));
      onFait();
    },
  });
  return (
    <>
      <h3>Arrêts</h3>
      <Tableau aria-label="Arrêts">
        <thead>
          <tr>
            <th>Ordre</th>
            <th>Nom</th>
            <th>Abscisse</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {ligne.arrets.map((a) => {
            const saisi = noms[a.id] ?? a.nom;
            const valide = saisi.trim().length >= 2 && saisi.trim() !== a.nom;
            return (
              <tr key={a.id}>
                <td data-libelle="Ordre">{a.ordre}</td>
                <td data-libelle="Nom">
                  <input
                    aria-label={`Nom de l'arrêt ${a.ordre}`}
                    value={saisi}
                    maxLength={120}
                    onChange={(e) => setNoms((s) => ({ ...s, [a.id]: e.target.value }))}
                  />
                </td>
                <td data-libelle="Abscisse">{a.abscisseM !== undefined ? `${a.abscisseM} m` : '—'}</td>
                <td>
                  <button
                    type="button"
                    className="secondaire"
                    disabled={!valide || m.isPending}
                    onClick={() => m.mutate({ id: a.id, nom: saisi.trim() })}
                  >
                    Renommer
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Tableau>
      <ErreurAction erreur={m.error} />
    </>
  );
}

function ActivationSuppression({
  ligne,
  onFait,
  onSupprimee,
}: {
  ligne: LigneDetail;
  onFait: () => void;
  onSupprimee: () => void;
}) {
  const api = useApi();
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const activer = useMutation({
    mutationFn: (active: boolean) => api.patch(`/admin/lignes/${ligne.id}`, { active }),
    onSuccess: onFait,
  });
  const supprimer = useMutation({
    mutationFn: () => api.supprimer(`/admin/lignes/${ligne.id}`),
    onSuccess: () => {
      onFait();
      onSupprimee();
    },
  });
  const erreurSuppression = supprimer.error instanceof ErreurApi ? supprimer.error : null;
  const utilisee = erreurSuppression?.code === 'LIGNE_UTILISEE';

  return (
    <div className="formulaire">
      <fieldset>
        <legend>Activation et suppression</legend>
        <button type="button" className="secondaire" disabled={activer.isPending} onClick={() => activer.mutate(!ligne.active)}>
          {ligne.active ? 'Désactiver la ligne' : 'Réactiver la ligne'}
        </button>
        {confirmation === null ? (
          <button type="button" className="secondaire" onClick={() => setConfirmation('')}>
            Supprimer la ligne
          </button>
        ) : (
          <>
            <label>
              Retapez « {ligne.nom} » pour confirmer la suppression définitive
              <input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
            </label>
            <button
              type="button"
              disabled={confirmation !== ligne.nom || supprimer.isPending}
              onClick={() => supprimer.mutate()}
            >
              Supprimer définitivement
            </button>
            <button
              type="button"
              className="lien"
              onClick={() => {
                setConfirmation(null);
                supprimer.reset();
              }}
            >
              Annuler
            </button>
          </>
        )}
        <p className="discret">
          Une ligne qui a déjà servi ne peut pas être supprimée, seulement désactivée. Une ligne qui a
          des services ouverts ne peut pas être désactivée.
        </p>
      </fieldset>
      <ServicesOuverts erreur={activer.error} />
      {utilisee ? (
        <p role="alert" className="erreur">
          Cette ligne a déjà été utilisée ({String(erreurSuppression?.corps?.services ?? '?')} service(s)) : elle
          ne peut pas être supprimée.{' '}
          {ligne.active && (
            <button
              type="button"
              className="lien"
              onClick={() => {
                supprimer.reset();
                setConfirmation(null);
                activer.mutate(false);
              }}
            >
              La désactiver à la place
            </button>
          )}
        </p>
      ) : (
        <ErreurAction erreur={supprimer.error} />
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
