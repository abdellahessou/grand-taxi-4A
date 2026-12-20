import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import type { LigneResume, Ville } from '../api/types';
import { useApi } from '../auth/session';
import { Etat } from '../commun/Etat';
import { DetailLigne } from './DetailLigne';
import { ServicesOuverts } from './ServicesOuverts';

/**
 * EF-28 : villes et lignes. Une ligne s'importe en GeoJSON (même format que le script
 * importer:lignes) ; la ville nommée dans le fichier doit déjà exister (sinon 400).
 * Désactiver une ligne la retire des recherches sans perdre son historique.
 * 6-B : fiche de la ligne choisie (DetailLigne) et lien vers ses statistiques. Un réimport ou
 * une désactivation avec des services ouverts est refusé (409) avec la liste des taxis.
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
  const rafraichir = () => {
    void qc.invalidateQueries({ queryKey: ['lignes'] });
    void qc.invalidateQueries({ queryKey: ['villes'] });
    void qc.invalidateQueries({ queryKey: ['ligne'] });
    void qc.invalidateQueries({ queryKey: ['tarifs'] });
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
      <ServicesOuverts erreur={importer.error ?? activer.error} />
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
                <td className="actions">
                  <button
                    type="button"
                    className="secondaire"
                    onClick={() => activer.mutate({ id: l.id, active: !l.active })}
                  >
                    {l.active ? 'Désactiver' : 'Activer'}
                  </button>
                  <Link to={`/statistiques?ligneId=${l.id}`} aria-label={`Statistiques de ${l.nom}`}>
                    Statistiques
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Etat>
      {choisie && <DetailLigne key={choisie} id={choisie} onSupprimee={() => setChoisie(null)} />}
    </section>
  );
}
