import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { LigneResume, Statistiques } from '../api/types';
import { useApi } from '../auth/session';
import { Etat } from '../commun/Etat';
import { jourUtc } from '../commun/format';

/** 24 créneaux d'une heure (heure de Rabat = UTC, décision de 4D). */
export function creneaux(s: Statistiques): { heure: string; reservations: number; prevision: number }[] {
  return Array.from({ length: 24 }, (_, h) => ({
    heure: `${String(h).padStart(2, '0')}h`,
    reservations: s.parCreneau.filter((c) => c.heure === h).reduce((a, c) => a + c.total, 0),
    prevision: s.prevision.filter((c) => c.heure === h).reduce((a, c) => a + c.passagers, 0),
  }));
}

/**
 * EF-30 (D7 a) : réservations par ligne et par créneau d'une heure, taux d'expiration et de
 * refus, calculés en SQL à la demande. La prévision (EF-45) arrive avec le module IA
 * (S11–S12) : la série reste vide d'ici là.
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
  const avecPrevision = (q.data?.prevision.length ?? 0) > 0;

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
      <Etat chargement={q.isPending} erreur={q.error}>
        {q.data && (
          <>
            <div className="indicateurs">
              <p>
                <strong>{q.data.total}</strong> demandes
              </p>
              <p>
                <strong>{q.data.tauxExpiration} %</strong> expirées
              </p>
              <p>
                <strong>{q.data.tauxRefus} %</strong> refusées
              </p>
            </div>
            <h2>Demandes par créneau d'une heure</h2>
            <div className="graphique">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={creneaux(q.data)}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="heure" interval={1} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="reservations" name="Demandes" fill="#1f5fa8" />
                  {avecPrevision && <Bar dataKey="prevision" name="Prévision" fill="#9aa5b1" />}
                </BarChart>
              </ResponsiveContainer>
            </div>
            {!avecPrevision && (
              <p className="discret">Prévision de la demande : disponible avec le module IA (S11–S12).</p>
            )}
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
                      {l.expirees} ({l.tauxExpiration} %)
                    </td>
                    <td>
                      {l.refusees} ({l.tauxRefus} %)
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
    </section>
  );
}
