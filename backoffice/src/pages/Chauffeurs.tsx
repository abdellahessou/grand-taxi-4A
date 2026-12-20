import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ChauffeurDossier, StatutValidation } from '../api/types';
import { useApi } from '../auth/session';
import { Etat, ErreurAction } from '../commun/Etat';
import { LIBELLES_STATUT } from '../commun/format';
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
      <span className={`pastille ${actuel}`}>{LIBELLES_STATUT[actuel]}</span>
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
      <h1>Chauffeurs</h1>
      {creation ? (
        <NouveauChauffeur onFermer={() => setCreation(false)} />
      ) : (
        <p>
          <button type="button" onClick={() => setCreation(true)}>
            Nouveau chauffeur
          </button>
        </p>
      )}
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
      <Etat chargement={q.isPending} erreur={q.error}>
        {q.data?.length === 0 && <p className="discret">Aucun dossier.</p>}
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
              {c.suspendu && <span className="pastille REFUSE">Suspendu</span>}
              {boutons('chauffeurs', c.id, c.statut, `le chauffeur ${c.telephone}`)}
            </header>
            <table>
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
                    <td>n° {v.numeroTaxi}</td>
                    <td>{v.immatriculation}</td>
                    <td>{v.capacite}</td>
                    <td>{boutons('vehicules', v.id, v.statut, `le véhicule ${v.immatriculation}`)}</td>
                    <td>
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
            </table>
          </article>
        ))}
      </Etat>
    </section>
  );
}
