import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { LigneResume, Statistiques } from '../api/types';
import { useApi } from '../auth/session';
import { Etat } from '../commun/Etat';
import { jourUtc, nombre } from '../commun/format';
import { SectionPrevision } from './PrevisionDemande';

/** 24 créneaux d'une heure (heure de Rabat = UTC, décision de 4D). */
export function creneaux(s: Statistiques): { heure: string; reservations: number }[] {
  return Array.from({ length: 24 }, (_, h) => ({
    heure: `${String(h).padStart(2, '0')}h`,
    reservations: s.parCreneau.filter((c) => c.heure === h).reduce((a, c) => a + c.total, 0),
  }));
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
      <h1>Statistiques</h1>
      <div className="filtres">
        <label>
          Du
          <input type="date" value={du} onChange={(e) => setDu(e.target.value)} />
        </label>
        <label>
          Au
          <input type="date" value={au} onChange={(e) => setAu(e.target.value)} />
        </label>
        <label>
          Ligne
          <select value={ligneId} onChange={(e) => setLigneId(e.target.value)}>
            <option value="">Toutes</option>
            {lignes.data?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nom}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="discret">Heures de Rabat (UTC depuis le 20/09/2026).</p>
      <Etat requete={q}>
        {q.data && (
          <>
            <div className="indicateurs">
              <p>
                <strong>{q.data.total}</strong> demandes
              </p>
              <p>
                <strong>{nombre(q.data.tauxExpiration, 1)} %</strong> expirées
              </p>
              <p>
                <strong>{nombre(q.data.tauxRefus, 1)} %</strong> refusées
              </p>
            </div>
            {q.data.simulees > 0 && (
              <p role="note" className="simulees">
                <strong>Données simulées</strong> : {q.data.simulees} de ces {q.data.total} demandes
                viennent du simulateur, pas de vrais clients.
              </p>
            )}
            <h2>Demandes par créneau d'une heure</h2>
            <div className="graphique">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={creneaux(q.data)}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="heure" interval={1} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="reservations" name="Demandes" fill="#1f5fa8" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <h2>Par ligne</h2>
            <table>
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
                    <td>{l.nom}</td>
                    <td>{l.total}</td>
                    <td>{l.terminees}</td>
                    <td>{l.placesTransportees}</td>
                    <td>
                      {l.expirees} ({nombre(l.tauxExpiration, 1)} %)
                    </td>
                    <td>
                      {l.refusees} ({nombre(l.tauxRefus, 1)} %)
                    </td>
                    <td>{l.annulees}</td>
                    <td>{l.nonPresentees}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {q.data.parLigne.length === 0 && <p className="discret">Aucune demande sur la période.</p>}
          </>
        )}
      </Etat>
      <SectionPrevision ligneId={ligneId} />
    </section>
  );
}
