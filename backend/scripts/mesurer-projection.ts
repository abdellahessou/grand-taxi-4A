import { Pool } from 'pg';
import { fenetreTaxi, PositionPrecedente, SORTIE_FENETRE_M } from '../src/temps-reel/regles';

/**
 * Partie 5B-bis : mesure de l'erreur d'abscisse du taxi, avant et après projeter_sur_ligne.
 *
 * Pour chaque zone, un taxi virtuel roule à 30 km/h et envoie une position tous les 20 m
 * (toutes les 2,4 s), décalée de 15 m (erreur GPS). Deux scénarios :
 *  - « fixe » : décalage dans une direction constante, parcours refait pour les 8 directions
 *    (0°, 45°, …, 315°) ; c'est le cas le plus dur (biais constant, comme un GPS qui dérive) ;
 *  - « tournant » : la direction tourne de 45° à chaque position (bruit), 8 phases de départ.
 * On garde l'erreur maximale |abscisse calculée − abscisse vraie| :
 *  - avant : ST_LineLocatePoint sur le tracé entier (code d'avant la migration 012) ;
 *  - après : projeter_sur_ligne avec la fenêtre et l'abscisse attendue, exactement comme
 *    PositionsService (fenetreTaxi, puis tracé entier si la projection est à plus de
 *    SORTIE_FENETRE_M).
 * Le script ne lit que la base (aucune écriture) : npm run mesure:projection.
 */
const ERREUR_GPS_M = 15;
const PAS_M = 20;
const VITESSE_KMH = 30;
const DT_MS = (PAS_M / (VITESSE_KMH / 3.6)) * 1000;
const SEUILS = { position_retrait_s: 60 };

const ZONES: [string, number, number | null][] = [
  ['Bab Chellah → Hay Riad', 1200, 1700],
  ['Hay Riad → Agdal', 5950, 6450],
  ['Hay Riad → Bab Chellah', 8800, 9000],
  ['Agdal → Hay Riad', 0, null],
  ['Bab Chellah → Hay Riad', 0, null],
  ['Hay Riad → Agdal', 0, null],
  ['Hay Riad → Bab Chellah', 0, null],
];

interface Releve {
  avant: number;
  apres: number;
}

async function parcourir(
  pool: Pool,
  ligneId: string,
  de: number,
  a: number,
  cap0: number,
  tournant: boolean,
): Promise<Releve[]> {
  const releves: Releve[] = [];
  let prec: PositionPrecedente | null = null;
  let t = 0;
  for (let m = de, i = 0; m <= a; m += PAS_M, t += DT_MS, i++) {
    const cap = tournant ? (cap0 + i * 45) % 360 : cap0;
    const p = (
      await pool.query<{ lon: number; lat: number; avant: number }>(
        `SELECT ST_X(q) AS lon, ST_Y(q) AS lat,
                ST_LineLocatePoint(l.trace, q) * l.longueur_m AS avant
           FROM ligne l,
                LATERAL (SELECT ST_Project(ST_LineInterpolatePoint(l.trace, $2::float / l.longueur_m)
                                  ::geography, $3::float, radians($4::float))::geometry AS q) x
          WHERE l.id = $1`,
        [ligneId, m, ERREUR_GPS_M, cap],
      )
    ).rows[0];
    const f = fenetreTaxi(prec, ligneId, t, SEUILS);
    const projeter = async (min: number | null, max: number | null, attendue: number | null) =>
      (
        await pool.query<{ abscisse: number; distance: number }>(
          `SELECT round(abscisse_m)::int AS abscisse, distance_m AS distance
             FROM projeter_sur_ligne($1, ST_SetSRID(ST_MakePoint($2, $3), 4326), $4, $5, $6)`,
          [ligneId, p.lon, p.lat, min, max, attendue],
        )
      ).rows[0];
    let r = await projeter(f.min, f.max, f.attendue);
    if (f.min !== null && r.distance > SORTIE_FENETRE_M) r = await projeter(null, null, f.attendue);
    releves.push({ avant: Math.abs(p.avant - m), apres: Math.abs(r.abscisse - m) });
    prec = { ligneId, abscisse: r.abscisse, vitesse: VITESSE_KMH, horodatage: t };
  }
  return releves;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL manquante (voir .env.example)');
  const pool = new Pool({ connectionString: url });
  try {
    console.log(
      `Taxi virtuel : ${VITESSE_KMH} km/h, une position tous les ${PAS_M} m, ` +
        `erreur GPS ${ERREUR_GPS_M} m dans 8 directions.\n`,
    );
    for (const tournant of [false, true]) {
      console.log(`\nScénario ${tournant ? 'tournant' : 'fixe'}\n`);
      console.log(
        '| Ligne | Zone (m) | Positions | Erreur max avant (m) | Erreur max après (m) | ' +
          'Positions > 30 m avant | après |',
      );
      console.log('|---|---|---|---|---|---|---|');
      for (const [nom, de, fin] of ZONES) {
        const l = (
          await pool.query<{ id: string; longueur_m: number }>(
            'SELECT id, longueur_m FROM ligne WHERE nom = $1',
            [nom],
          )
        ).rows[0];
        if (!l) throw new Error(`Ligne absente : ${nom}`);
        const a = fin ?? l.longueur_m;
        const tous: Releve[] = [];
        for (let cap = 0; cap < 360; cap += 45) {
          tous.push(...(await parcourir(pool, l.id, de, a, cap, tournant)));
        }
        const max = (k: keyof Releve) => Math.round(Math.max(...tous.map((x) => x[k])));
        const plus30 = (k: keyof Releve) => tous.filter((x) => x[k] > 30).length;
        console.log(
          `| ${nom} | ${fin === null ? 'tracé entier' : `${de}–${a}`} | ${tous.length} | ` +
            `${max('avant')} | ${max('apres')} | ${plus30('avant')} | ${plus30('apres')} |`,
        );
      }
    }
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
