import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Statistiques } from '../api/types';
import { nombre, quantite } from '../commun/format';

/*
 * Graphiques de la page Statistiques. Une couleur désigne toujours la même chose, les textes
 * restent en couleur de texte, et chaque graphique a son tableau de chiffres sur la page.
 */

const AXE = { fontSize: 12, fill: 'var(--discret)' } as const;
const BULLE = {
  borderRadius: 10,
  border: '1px solid var(--bord)',
  fontSize: 14,
  color: 'var(--texte)',
} as const;
const TEXTE_BULLE = { color: 'var(--texte)' } as const;

type Creneau = { heure: string; reservations: number };

/** Heures les plus chargées ; vide sans demande, ou si trop d'heures sont à égalité. */
export function pointes(donnees: Creneau[]): string[] {
  const max = Math.max(0, ...donnees.map((d) => d.reservations));
  const h = donnees.filter((d) => max > 0 && d.reservations === max).map((d) => d.heure);
  return h.length <= 3 ? h : [];
}

/** « 08h » de l'API de calcul devient « 8 h » dans une phrase ou sur l'axe. */
const heureLisible = (h: string) => `${Number(h.slice(0, 2))} h`;

export function DemandesParHeure({ donnees }: { donnees: Creneau[] }) {
  const hautes = pointes(donnees);
  const max = Math.max(0, ...donnees.map((d) => d.reservations));
  // Les heures presque aussi chargées que la première ressortent aussi (le matin et le soir).
  const forte = (n: number) => hautes.length > 0 && n >= max * 0.85;
  const affichees = donnees.filter((d) => forte(d.reservations)).length <= 3;
  return (
    <div className="bloc">
      <h2>Demandes par heure</h2>
      <p className="discret">
        {hautes.length === 0 && 'Nombre de demandes à chaque heure.'}
        {hautes.length > 0 &&
          `${hautes.length > 1 ? 'Heures les plus chargées' : 'Heure la plus chargée'} : ${hautes
            .map(heureLisible)
            .join(', ')} (${quantite(max, 'demande')}).`}
      </p>
      <ResponsiveContainer width="100%" height="100%" minHeight={260} className="graphe">
        <BarChart data={donnees} margin={{ top: 20, right: 0, bottom: 0, left: 0 }} barCategoryGap="14%">
          <CartesianGrid vertical={false} stroke="var(--bord-ligne)" />
          <XAxis
            dataKey="heure"
            tickFormatter={heureLisible}
            tick={AXE}
            tickLine={false}
            axisLine={{ stroke: 'var(--bord-champ)' }}
            interval="preserveStartEnd"
            minTickGap={10}
          />
          <YAxis allowDecimals={false} tick={AXE} tickLine={false} axisLine={false} width={36} />
          <Tooltip
            cursor={{ fill: 'var(--survol)' }}
            contentStyle={BULLE}
            itemStyle={TEXTE_BULLE}
            labelFormatter={(h) => heureLisible(String(h))}
            formatter={(v) => nombre(Number(v), 0)}
          />
          <Bar
            dataKey="reservations"
            name="Demandes"
            isAnimationActive={false}
            shape={(p) => (
              <Rectangle
                {...p}
                radius={[4, 4, 0, 0]}
                fill={forte(Number(p.payload?.reservations)) ? 'var(--bleu)' : 'var(--bleu-moyen)'}
              />
            )}
          >
            {affichees && (
              <LabelList
                dataKey="reservations"
                position="top"
                fontSize={12}
                fontWeight={700}
                fill="var(--texte)"
                formatter={(v) => (forte(Number(v)) ? nombre(Number(v), 0) : '')}
              />
            )}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

type LigneStat = Statistiques['parLigne'][number];

/** Une demande encore ouverte n'a pas de résultat : elle complète la barre sans être cachée. */
const RESULTATS = [
  { cle: 'terminees', nom: 'Terminées', couleur: 'var(--g-terminee)', texte: '#fff' },
  { cle: 'refusees', nom: 'Refusées', couleur: 'var(--g-refusee)', texte: 'var(--texte)' },
  { cle: 'expirees', nom: 'Expirées', couleur: 'var(--g-expiree)', texte: 'var(--texte)' },
  { cle: 'annulees', nom: 'Annulées', couleur: 'var(--g-annulee)', texte: 'var(--texte)' },
  { cle: 'nonPresentees', nom: 'Client absent', couleur: 'var(--g-absent)', texte: 'var(--texte)' },
  { cle: 'enCours', nom: 'En cours', couleur: 'var(--g-en-cours)', texte: 'var(--texte)' },
] as const;

export const enCours = (l: LigneStat) =>
  Math.max(0, l.total - l.terminees - l.refusees - l.expirees - l.annulees - l.nonPresentees);

/** Une barre à 100 % par ligne : deux lignes se comparent même si leurs volumes diffèrent. */
export function ResultatParLigne({ lignes }: { lignes: LigneStat[] }) {
  const donnees = lignes.map((l) => ({ ...l, enCours: enCours(l) }));
  const series = RESULTATS.filter((r) => r.cle !== 'enCours' || donnees.some((l) => l.enCours > 0));
  return (
    <div className="bloc">
      <h2>Résultat des demandes par ligne</h2>
      <p className="discret">Part de chaque résultat ; les nombres sont dans le tableau plus bas.</p>
      <div className="resultats">
        {donnees.map((l) => (
          <div key={l.ligneId}>
            <p>
              <strong>{l.nom}</strong>
              <span>
                {quantite(l.total, 'demande')}, {quantite(l.placesTransportees, 'place')}
              </span>
            </p>
            <ResponsiveContainer width="100%" height={24}>
              <BarChart
                layout="vertical"
                data={[l]}
                stackOffset="expand"
                margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
              >
                <XAxis type="number" hide domain={[0, 1]} />
                <YAxis type="category" dataKey="nom" hide />
                <Tooltip
                  cursor={false}
                  contentStyle={BULLE}
                  itemStyle={TEXTE_BULLE}
                  wrapperStyle={{ zIndex: 2 }}
                  allowEscapeViewBox={{ x: false, y: true }}
                  formatter={(v) => `${nombre(Number(v), 0)} (${nombre((Number(v) / l.total) * 100, 1)} %)`}
                />
                {series.map((r) => (
                  <Bar
                    key={r.cle}
                    dataKey={r.cle}
                    name={r.nom}
                    stackId="resultat"
                    barSize={24}
                    fill={r.couleur}
                    stroke="var(--surface)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey={r.cle}
                      content={({ x, y, width, height, value }) =>
                        Number(width) < 34 ? null : (
                          <text
                            x={Number(x) + Number(width) / 2}
                            y={Number(y) + Number(height) / 2}
                            dy="0.35em"
                            textAnchor="middle"
                            fontSize={12}
                            fontWeight={600}
                            fill={r.texte}
                          >
                            {nombre((Number(value) / l.total) * 100, 0)} %
                          </text>
                        )
                      }
                    />
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        ))}
      </div>
      <ul className="legende-graphique">
        {series.map((r) => (
          <li key={r.cle}>
            <span style={{ background: r.couleur }} />
            {r.nom}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Demande simulée (aire bleue) et prévision (ligne ambre en tirets) : le trait diffère aussi. */
export function CourbePrevision({
  donnees,
  reel,
}: {
  donnees: { heure: string; prevues: number; reelles?: number }[];
  reel: boolean;
}) {
  return (
    <>
      <ul className="legende-graphique">
        {reel && (
          <li>
            <svg width="26" height="8" aria-hidden="true">
              <path d="M0 4h26" stroke="var(--bleu)" strokeWidth="3" />
            </svg>
            Demande simulée
          </li>
        )}
        <li>
          <svg width="26" height="8" aria-hidden="true">
            <path d="M0 4h26" stroke="var(--ambre)" strokeWidth="3" strokeDasharray="6 4" />
          </svg>
          Prévision
        </li>
      </ul>
      <ResponsiveContainer width="100%" height={270}>
        <ComposedChart data={donnees} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--bord-ligne)" />
          <XAxis
            dataKey="heure"
            tick={AXE}
            tickLine={false}
            axisLine={{ stroke: 'var(--bord-champ)' }}
            interval="preserveStartEnd"
            minTickGap={12}
          />
          <YAxis allowDecimals={false} tick={AXE} tickLine={false} axisLine={false} width={36} />
          <Tooltip
            contentStyle={BULLE}
            itemStyle={TEXTE_BULLE}
            formatter={(v, nom) => nombre(Number(v), nom === 'Prévision' ? 1 : 0)}
          />
          {reel && (
            <Area
              dataKey="reelles"
              name="Demande simulée"
              stroke="var(--bleu)"
              strokeWidth={2.5}
              fill="var(--bleu)"
              fillOpacity={0.1}
              activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          )}
          <Line
            dataKey="prevues"
            name="Prévision"
            stroke="var(--ambre)"
            strokeWidth={2.5}
            strokeDasharray="6 4"
            dot={false}
            activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </>
  );
}
