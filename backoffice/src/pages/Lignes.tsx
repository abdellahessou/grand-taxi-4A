import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ChangeEvent } from 'react';
import type { LigneResume, Ville } from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, Vide } from '../commun/Etat';
import { nombre, quantite } from '../commun/format';
import { Icone } from '../commun/Icone';
import { ListeDetail } from '../commun/ListeDetail';
import { Pastille } from '../commun/Pastille';
import { DetailLigne } from './DetailLigne';
import { ServicesOuverts } from './ServicesOuverts';

/**
 * EF-28 : villes et lignes. Une ligne s'importe en GeoJSON (même format que le script
 * importer:lignes) ; la ville nommée dans le fichier doit déjà exister (sinon 400).
 * 6-B : lignes rangées par ville à gauche, fiche de la ligne choisie à droite (DetailLigne). Un
 * réimport avec des services ouverts est refusé (409) avec la liste des taxis.
 */
export function PageLignes() {
  const api = useApi();
  const qc = useQueryClient();
  const fichier = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const villes = useQuery({ queryKey: ['villes'], queryFn: () => api.get<Ville[]>('/admin/villes') });
  const lignes = useQuery({
    queryKey: ['lignes'],
    queryFn: () => api.get<LigneResume[]>('/lignes'),
  });
  const importer = useMutation({
    mutationFn: (geojson: unknown) =>
      api.post<{ nom: string; arrets: number; cree: boolean }>('/admin/lignes', geojson),
    onSuccess: (r) => {
      setMessage(`${r.nom} ${r.cree ? 'créée' : 'mise à jour'} (${r.arrets} arrêts)`);
      for (const cle of ['lignes', 'villes', 'ligne', 'tarifs']) {
        void qc.invalidateQueries({ queryKey: [cle] });
      }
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
      <EnTetePage
        titre="Lignes et villes"
        actions={
          <>
            <input
              ref={fichier}
              type="file"
              hidden
              accept=".geojson,.json,application/geo+json"
              onChange={choisirFichier}
            />
            <button type="button" disabled={importer.isPending} onClick={() => fichier.current?.click()}>
              <Icone nom="importer" />
              Importer un GeoJSON
            </button>
          </>
        }
      >
        Gérer les tracés, les arrêts et les tarifs par place.
      </EnTetePage>
      {message && <p role="status">{message}</p>}
      <ServicesOuverts erreur={importer.error} />
      <Etat requete={villes}>
        <Etat requete={lignes}>
          {villes.data?.length === 0 ? (
            <Vide titre="Aucune ville." />
          ) : (
            <ListeDetail
              libelle="Lignes par ville"
              groupes={(villes.data ?? []).map((v) => ({
                cle: v.id,
                entete: (
                  <>
                    <h2>{v.nom}</h2>
                    <span>
                      {quantite(v.lignesActives, 'ligne active', 'lignes actives')} sur {v.lignes}
                    </span>
                  </>
                ),
                elements: (lignes.data ?? []).filter((l) => l.ville === v.nom),
              }))}
              cle={(l) => l.id}
              nomDetail={() => 'Détail de la ligne'}
              ligne={(l) => (
                <>
                  <span className="texte">
                    <strong>{l.nom}</strong>
                    <small>
                      {nombre(l.longueurM / 1000, 1)} km, {l.tarifDh.toLocaleString('fr-FR')} DH la place
                      {l.tarifNuitDh !== null && `, ${l.tarifNuitDh.toLocaleString('fr-FR')} DH la nuit`}
                    </small>
                  </span>
                  <PastilleLigne active={l.active} />
                </>
              )}
              detail={(l) => <DetailLigne id={l.id} />}
            />
          )}
        </Etat>
      </Etat>
    </section>
  );
}

const PastilleLigne = ({ active }: { active: boolean }) => (
  <Pastille ton={active ? 'succes' : 'neutre'}>{active ? 'Active' : 'Inactive'}</Pastille>
);
