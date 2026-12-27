import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ChauffeurDossier, StatutValidation } from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, ErreurAction, Vide } from '../commun/Etat';
import { Pastille, PastilleStatut } from '../commun/Pastille';
import { Tableau } from '../commun/Tableau';
import { NouveauChauffeur } from './NouveauChauffeur';

type Objet = 'chauffeurs' | 'vehicules' | 'agrements';

/**
 * EF-27 / RM-14 : le chauffeur, chacun de ses véhicules et chaque agrément sont validés
 * séparément. Un chauffeur ne peut ouvrir un service qu'avec les trois au statut Validé.
 * 6-A (RM-19) : les comptes sont créés ici par l'ADMIN, déjà validés ; le filtre montre donc
 * tous les dossiers par défaut. Le CIN est affiché en entier : la page est réservée à l'ADMIN.
 */
export function PageChauffeurs() {
  const api = useApi();
  const qc = useQueryClient();
  const [filtre, setFiltre] = useState<StatutValidation | ''>('');
  const [creation, setCreation] = useState(false);
  const q = useQuery({
    queryKey: ['chauffeurs', filtre],
    queryFn: () =>
      api.get<ChauffeurDossier[]>(`/admin/chauffeurs${filtre ? `?statut=${filtre}` : ''}`),
  });
  const statut = useMutation({
    mutationFn: (v: { objet: Objet; id: string; statut: StatutValidation }) =>
      api.patch(`/admin/${v.objet}/${v.id}/statut`, { statut: v.statut }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['chauffeurs'] }),
  });

  const boutons = (objet: Objet, id: string, actuel: StatutValidation, nom: string) => (
    <span className="actions">
      <PastilleStatut statut={actuel} />
      {actuel !== 'VALIDE' && (
        <button
          type="button"
          aria-label={`Valider ${nom}`}
          onClick={() => statut.mutate({ objet, id, statut: 'VALIDE' })}
        >
          Valider
        </button>
      )}
      {actuel !== 'REFUSE' && (
        <button
          type="button"
          className="secondaire"
          aria-label={`Refuser ${nom}`}
          onClick={() => statut.mutate({ objet, id, statut: 'REFUSE' })}
        >
          Refuser
        </button>
      )}
    </span>
  );

  return (
    <section>
      <EnTetePage
        titre="Chauffeurs"
        actions={
          !creation && (
            <button type="button" onClick={() => setCreation(true)}>
              Nouveau chauffeur
            </button>
          )
        }
      />
      {creation && <NouveauChauffeur onFermer={() => setCreation(false)} />}
      <label className="filtre">
        Statut du chauffeur
        <select value={filtre} onChange={(e) => setFiltre(e.target.value as StatutValidation | '')}>
          <option value="">Tous</option>
          <option value="EN_ATTENTE">En attente</option>
          <option value="VALIDE">Validés</option>
          <option value="REFUSE">Refusés</option>
        </select>
      </label>
      <ErreurAction erreur={statut.error} />
      <Etat requete={q}>
        {q.data?.length === 0 && <Vide titre="Aucun dossier." />}
        {q.data?.map((c) => (
          <article key={c.id} className="carte">
            <header>
              <h2>{[c.prenom, c.nom].filter(Boolean).join(' ') || c.telephone}</h2>
              <span className="discret">{c.telephone}</span>
              {c.cin && <span className="discret">CIN {c.cin}</span>}
              <span className="discret">
                Permis de confiance {c.numeroPermis}
                {c.permisFin && ` · fin ${c.permisFin}`}
              </span>
              {c.suspendu && <Pastille ton="refus">Suspendu</Pastille>}
              {boutons('chauffeurs', c.id, c.statut, `le chauffeur ${c.telephone}`)}
            </header>
            <Tableau>
              <thead>
                <tr>
                  <th>Taxi</th>
                  <th>Immatriculation</th>
                  <th>Places</th>
                  <th>Véhicule</th>
                  <th>Agrément</th>
                </tr>
              </thead>
              <tbody>
                {c.vehicules.map((v) => (
                  <tr key={v.id}>
                    <td data-libelle="Taxi">n° {v.numeroTaxi}</td>
                    <td data-libelle="Immatriculation">{v.immatriculation}</td>
                    <td data-libelle="Places">{v.capacite}</td>
                    <td data-libelle="Véhicule">{boutons('vehicules', v.id, v.statut, `le véhicule ${v.immatriculation}`)}</td>
                    <td data-libelle="Agrément">
                      <div className="discret">
                        {v.agrement.numero} · {v.agrement.titulaire} · fin {v.agrement.dateFin}
                      </div>
                      {boutons(
                        'agrements',
                        v.agrement.id,
                        v.agrement.statut,
                        `l'agrément ${v.agrement.numero}`,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          </article>
        ))}
      </Etat>
    </section>
  );
}
