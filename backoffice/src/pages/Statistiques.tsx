import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { LigneResume, Statistiques } from '../api/types';
import { useApi } from '../auth/session';
import { EnTetePage } from '../commun/EnTetePage';
import { Etat, Vide } from '../commun/Etat';
import { jourUtc, nombre, quantite } from '../commun/format';
import { Icone } from '../commun/Icone';
import { Tableau } from '../commun/Tableau';
import { DemandesParHeure, ResultatParLigne } from './graphiques';
import { SectionPrevision } from './PrevisionDemande';

/** 24 créneaux d'une heure (heure de Rabat = UTC, décision de 4D). */
export function creneaux(s: Statistiques): { heure: string; reservations: number }[] {
  return Array.from({ length: 24 }, (_, h) => ({
    heure: `${String(h).padStart(2, '0')}h`,
    reservations: s.parCreneau.filter((c) => c.heure === h).reduce((a, c) => a + c.total, 0),
  }));
}

/** « Du lundi 14 au dimanche 20 décembre 2026, heure de Rabat », d'après les dates choisies. */
export function periode(du: string, au: string): string {
  const ecrire = (j: string, o: Intl.DateTimeFormatOptions) =>
    new Date(j).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', timeZone: 'UTC', ...o });
  if (!du || !au) return 'Choisissez une date de début et une date de fin.';
  const fin = ecrire(au, { month: 'long', year: 'numeric' });
  if (du === au) return `Le ${fin}, heure de Rabat`;
  const debut = ecrire(du, {
    ...(du.slice(0, 7) !== au.slice(0, 7) && { month: 'long' }),
    ...(du.slice(0, 4) !== au.slice(0, 4) && { year: 'numeric' }),
  });
  return `Du ${debut} au ${fin}, heure de Rabat`;
}

/** Chiffre clé : libellé, valeur, précision. */
function Chiffre({ libelle, valeur, detail }: { libelle: string; valeur: string; detail: string }) {
  return (
    <div>
      <span>{libelle}</span>
      <strong>{valeur}</strong>
      <small>{detail}</small>
    </div>
  );
}

function ChiffresCles({ s }: { s: Statistiques }) {
  const somme = (cle: 'terminees' | 'refusees' | 'expirees') =>
    s.parLigne.reduce((a, l) => a + l[cle], 0);
  // Sans demande, un taux n'a pas de sens : 0 % ferait croire à un résultat.
  const taux = (t: number) => (s.total ? `${nombre(t, 1)} %` : '—');
  return (
    <section className="indicateurs" aria-label="Chiffres clés">
      <Chiffre
        libelle="Demandes"
        valeur={nombre(s.total, 0)}
        detail={
          s.propositions > 0
            ? `dont ${nombre(s.propositions, 0)} par proposition du chauffeur`
            : 'sur la période choisie'
        }
      />
      <Chiffre
        libelle="Terminées"
        valeur={taux((somme('terminees') / s.total) * 100)}
        detail={quantite(somme('terminees'), 'course')}
      />
      <Chiffre
        libelle="Refusées"
        valeur={taux(s.tauxRefus)}
        detail={`${nombre(somme('refusees'), 0)} par le chauffeur`}
      />
      <Chiffre
        libelle="Expirées"
        valeur={taux(s.tauxExpiration)}
        detail={`${nombre(somme('expirees'), 0)} sans réponse`}
      />
    </section>
  );
}

/**
 * EF-30 (D7 a) : réservations par ligne et par créneau d'une heure, taux d'expiration et de
 * refus, calculés en SQL à la demande. La prévision (EF-45, 6-E) a sa propre section et ses
 * propres semaines ; elle partage seulement le filtre de ligne.
 */
export function PageStatistiques() {
  const api = useApi();
  const [du, setDu] = useState(jourUtc(-6));
  const [au, setAu] = useState(jourUtc());
  // 6-B : le filtre de ligne vit dans l'URL (?ligneId=…), pour le lien « Statistiques » de
  // l'écran des lignes et pour une adresse partageable.
  const [params, setParams] = useSearchParams();
  const ligneId = params.get('ligneId') ?? '';
  const setLigneId = (id: string) =>
    setParams(id ? { ligneId: id } : {}, { replace: true });
  const lignes = useQuery({ queryKey: ['lignes'], queryFn: () => api.get<LigneResume[]>('/lignes') });
  const q = useQuery({
    queryKey: ['statistiques', du, au, ligneId],
    queryFn: () =>
      api.get<Statistiques>(
        `/admin/statistiques?${new URLSearchParams({ du, au, ...(ligneId ? { ligneId } : {}) })}`,
      ),
  });

  return (
    <section>
      <EnTetePage
        titre="Statistiques"
        actions={
          <div className="filtres">
            <label>
              Du
              <input type="date" value={du} max={au} onChange={(e) => setDu(e.target.value)} />
            </label>
            <label>
              Au
              <input type="date" value={au} min={du} onChange={(e) => setAu(e.target.value)} />
            </label>
            <label>
              Ligne
              <select value={ligneId} onChange={(e) => setLigneId(e.target.value)}>
                <option value="">Toutes les lignes</option>
                {lignes.data?.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nom}
                  </option>
                ))}
              </select>
            </label>
          </div>
        }
      >
        {periode(du, au)}
      </EnTetePage>
      <Etat requete={q}>
        {q.data && (
          <>
            {q.data.simulees > 0 && (
              <p role="note" className="simulees">
                <Icone nom="info" />
                <span>
                  <strong>Données simulées</strong> : {nombre(q.data.simulees, 0)} de ces{' '}
                  {nombre(q.data.total, 0)} demandes viennent du simulateur, pas de vrais clients.
                </span>
              </p>
            )}
            <ChiffresCles s={q.data} />
            {q.data.total === 0 ? (
              <Vide titre="Aucune demande sur la période.">Choisissez d'autres dates ou une autre ligne.</Vide>
            ) : (
              <>
                <div className="deux-blocs">
                  <DemandesParHeure donnees={creneaux(q.data)} />
                  <ResultatParLigne lignes={q.data.parLigne} />
                </div>
                <Tableau titre="Demandes par ligne" className="chiffres">
              <thead>
                <tr>
                  <th>Ligne</th>
                  <th>Demandes</th>
                  <th>Terminées</th>
                  <th>Places transportées</th>
                  <th>Expirées</th>
                  <th>Refusées</th>
                  <th>Annulées</th>
                  <th>Client absent</th>
                </tr>
              </thead>
              <tbody>
                {q.data.parLigne.map((l) => (
                  <tr key={l.ligneId}>
                    <th scope="row">{l.nom}</th>
                    <td data-libelle="Demandes">{l.total}</td>
                    <td data-libelle="Terminées">{l.terminees}</td>
                    <td data-libelle="Places transportées">{l.placesTransportees}</td>
                    <td data-libelle="Expirées">
                      {l.expirees} ({nombre(l.tauxExpiration, 1)} %)
                    </td>
                    <td data-libelle="Refusées">
                      {l.refusees} ({nombre(l.tauxRefus, 1)} %)
                    </td>
                    <td data-libelle="Annulées">{l.annulees}</td>
                    <td data-libelle="Client absent">{l.nonPresentees}</td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
              </>
            )}
          </>
        )}
      </Etat>
      <SectionPrevision ligneId={ligneId} />
    </section>
  );
}
