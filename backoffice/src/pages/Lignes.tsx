import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState, type ChangeEvent } from 'react';
import type { LigneDetail, LigneResume, Ville } from '../api/types';
import { useApi } from '../auth/session';
import { Etat, ErreurAction } from '../commun/Etat';

// Leaflet n'est chargé qu'à l'ouverture de cet écran.
const CarteLigne = lazy(() => import('./CarteLigne').then((m) => ({ default: m.CarteLigne })));

/**
 * EF-28 : villes et lignes. Une ligne s'importe en GeoJSON (même format que le script
 * importer:lignes) ; la ville nommée dans le fichier doit déjà exister (sinon 400).
 * Désactiver une ligne la retire des recherches sans perdre son historique.
 */
export function PageLignes() {
  const api = useApi();
  const qc = useQueryClient();
  const [choisie, setChoisie] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const villes = useQuery({ queryKey: ['villes'], queryFn: () => api.get<Ville[]>('/admin/villes') });
  const lignes = useQuery({
    queryKey: ['lignes'],
    queryFn: () => api.get<LigneResume[]>('/lignes'),
  });
  const detail = useQuery({
    queryKey: ['ligne', choisie],
    queryFn: () => api.get<LigneDetail>(`/lignes/${choisie}`),
    enabled: choisie !== null,
  });
  const rafraichir = () => {
    void qc.invalidateQueries({ queryKey: ['lignes'] });
    void qc.invalidateQueries({ queryKey: ['villes'] });
    void qc.invalidateQueries({ queryKey: ['ligne'] });
  };
  const activer = useMutation({
    mutationFn: (v: { id: string; active: boolean }) =>
      api.patch(`/admin/lignes/${v.id}`, { active: v.active }),
    onSuccess: rafraichir,
  });
  const importer = useMutation({
    mutationFn: (geojson: unknown) =>
      api.post<{ nom: string; arrets: number; cree: boolean }>('/admin/lignes', geojson),
    onSuccess: (r) => {
      setMessage(`${r.nom} ${r.cree ? 'créée' : 'mise à jour'} (${r.arrets} arrêts)`);
      rafraichir();
    },
  });

  async function choisirFichier(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    setMessage(null);
    if (!f) return;
    try {
      importer.mutate(JSON.parse(await f.text()));
    } catch {
      setMessage(`${f.name} : JSON illisible`);
    }
  }

  return (
    <section>
      <h1>Lignes et villes</h1>
      <Etat chargement={villes.isPending} erreur={villes.error}>
        <ul className="villes">
          {villes.data?.map((v) => (
            <li key={v.id}>
              <strong>{v.nom}</strong> · {v.lignesActives} ligne(s) active(s) sur {v.lignes}
            </li>
          ))}
        </ul>
      </Etat>
      <label className="import">
        Importer une ligne (GeoJSON)
        <input type="file" accept=".geojson,.json,application/geo+json" onChange={choisirFichier} />
      </label>
      {message && <p role="status">{message}</p>}
      <ErreurAction erreur={importer.error ?? activer.error} />
      <Etat chargement={lignes.isPending} erreur={lignes.error}>
        <table>
          <thead>
            <tr>
              <th>Ligne</th>
              <th>Sens</th>
              <th>Ville</th>
              <th>Longueur</th>
              <th>Tarif</th>
              <th>État</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lignes.data?.map((l) => (
              <tr key={l.id} className={l.id === choisie ? 'choisie' : undefined}>
                <td>
                  <button type="button" className="lien" onClick={() => setChoisie(l.id)}>
                    {l.nom}
                  </button>
                </td>
                <td>{l.sens === 'ALLER' ? 'Aller' : 'Retour'}</td>
                <td>{l.ville}</td>
                <td>{(l.longueurM / 1000).toFixed(1)} km</td>
                <td>
                  {l.tarifDh} DH{l.tarifNuitDh !== null ? ` · nuit ${l.tarifNuitDh} DH` : ''}
                </td>
                <td>{l.active ? 'Active' : 'Inactive'}</td>
                <td>
                  <button
                    type="button"
                    className="secondaire"
                    onClick={() => activer.mutate({ id: l.id, active: !l.active })}
                  >
                    {l.active ? 'Désactiver' : 'Activer'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Etat>
      {detail.data && (
        <Suspense fallback={<p className="discret">Chargement de la carte…</p>}>
          <h2>
            {detail.data.nom} · {detail.data.arrets.length} arrêts
          </h2>
          <CarteLigne ligne={detail.data} />
        </Suspense>
      )}
    </section>
  );
}
