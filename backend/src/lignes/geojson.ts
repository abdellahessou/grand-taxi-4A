import { PoolClient } from 'pg';

/*
 * Analyse et enregistrement d'une ligne GeoJSON, partagés par le script
 * npm run importer:geojson et par l'endpoint POST /admin/lignes (EF-28).
 */

export type Bbox = [number, number, number, number];

export interface LigneImport {
  nom: string;
  sens: 'ALLER' | 'RETOUR';
  ville: string;
  tarifDh: number;
  coordonnees: [number, number][];
  arrets: { nom: string; ordre: number; lon: number; lat: number }[];
}

// Seuls ces points décrivent la ligne. Les points "montee" et "descente" sont des
// observations simulées de l'étude de terrain : le simulateur les relira en 4D.
const TYPES_ARRET = new Set(['depart', 'arret', 'arrivee']);
const TYPES_OBSERVATION = new Set(['montee', 'descente']);

interface Feature {
  type: string;
  geometry: { type: string; coordinates: unknown };
  properties: Record<string, unknown> | null;
}

function estPosition(v: unknown): v is [number, number] {
  return Array.isArray(v) && v.length >= 2 && typeof v[0] === 'number' && typeof v[1] === 'number';
}

/** Lit un FeatureCollection et en extrait la ligne et ses arrêts, sans toucher à la base. */
export function analyserGeojson(donnees: unknown, fichier = 'GeoJSON'): LigneImport {
  const fc = donnees as { type?: string; features?: Feature[] };
  if (fc?.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
    throw new Error(`${fichier} : FeatureCollection attendu`);
  }
  const traces = fc.features.filter((f) => f.geometry?.type === 'LineString');
  if (traces.length !== 1) {
    throw new Error(`${fichier} : exactement un LineString attendu, ${traces.length} trouvé(s)`);
  }
  const p = traces[0].properties ?? {};
  const sens = String(p.sens ?? '').toUpperCase();
  if (sens !== 'ALLER' && sens !== 'RETOUR') {
    throw new Error(`${fichier} : sens "${String(p.sens)}" invalide (aller ou retour)`);
  }
  if (
    typeof p.ligne !== 'string' ||
    typeof p.ville !== 'string' ||
    typeof p.tarif_dh !== 'number'
  ) {
    throw new Error(`${fichier} : propriétés ligne, ville et tarif_dh obligatoires sur le tracé`);
  }
  const coords = traces[0].geometry.coordinates;
  if (!Array.isArray(coords) || coords.length < 2 || !coords.every(estPosition)) {
    throw new Error(`${fichier} : coordonnées du tracé invalides`);
  }

  const arrets: LigneImport['arrets'] = [];
  for (const f of fc.features) {
    if (f.geometry?.type !== 'Point') continue;
    const type = String(f.properties?.type ?? '');
    if (TYPES_OBSERVATION.has(type)) continue;
    if (!TYPES_ARRET.has(type)) {
      throw new Error(`${fichier} : type de point inconnu "${type}"`);
    }
    const pos = f.geometry.coordinates;
    const nom = f.properties?.nom;
    const ordre = f.properties?.ordre;
    if (!estPosition(pos) || typeof nom !== 'string' || typeof ordre !== 'number') {
      throw new Error(`${fichier} : arrêt incomplet (nom, ordre, coordonnées)`);
    }
    arrets.push({ nom, ordre, lon: pos[0], lat: pos[1] });
  }
  arrets.sort((a, b) => a.ordre - b.ordre);

  return {
    nom: p.ligne,
    sens,
    ville: p.ville,
    tarifDh: p.tarif_dh,
    coordonnees: coords.map((c) => [c[0], c[1]] as [number, number]),
    arrets,
  };
}

/** "minLon,minLat,maxLon,maxLat" : le même rectangle sert à découper la carte OSRM. */
export function lireBbox(texte: string | undefined): Bbox {
  const v = (texte ?? '').split(',').map((s) => Number(s.trim()));
  if (v.length !== 4 || v.some((n) => Number.isNaN(n)) || v[0] >= v[2] || v[1] >= v[3]) {
    throw new Error('RABAT_BBOX invalide : attendu "minLon,minLat,maxLon,maxLat"');
  }
  return v as Bbox;
}

export async function obtenirVille(client: PoolClient, nom: string, bbox: Bbox): Promise<string> {
  const existante = await client.query<{ id: string }>('SELECT id FROM ville WHERE nom = $1', [
    nom,
  ]);
  if (existante.rows.length > 0) {
    await client.query(
      'UPDATE ville SET emprise = ST_MakeEnvelope($2, $3, $4, $5, 4326) WHERE id = $1',
      [existante.rows[0].id, ...bbox],
    );
    return existante.rows[0].id;
  }
  const r = await client.query<{ id: string }>(
    'INSERT INTO ville (nom, emprise) VALUES ($1, ST_MakeEnvelope($2, $3, $4, $5, 4326)) RETURNING id',
    [nom, ...bbox],
  );
  return r.rows[0].id;
}

/** Crée ou remplace une ligne (clé : ville + nom) et ses arrêts. Renvoie son id et si elle est nouvelle. */
export async function enregistrerLigne(
  client: PoolClient,
  villeId: string,
  l: LigneImport,
): Promise<{ id: string; cree: boolean }> {
  const geojson = JSON.stringify({ type: 'LineString', coordinates: l.coordonnees });
  // La longueur se calcule en geography pour obtenir des mètres réels (et non des degrés).
  const existante = await client.query<{ id: string }>(
    'SELECT id FROM ligne WHERE ville_id = $1 AND nom = $2',
    [villeId, l.nom],
  );
  let ligneId: string;
  if (existante.rows.length > 0) {
    ligneId = existante.rows[0].id;
    await client.query(
      `UPDATE ligne
          SET sens = $2, trace = ST_SetSRID(ST_GeomFromGeoJSON($3), 4326),
              longueur_m = round(ST_Length(ST_SetSRID(ST_GeomFromGeoJSON($3), 4326)::geography)),
              tarif_dh = $4, tarif_nuit_dh = NULL
        WHERE id = $1`,
      [ligneId, l.sens, geojson, l.tarifDh],
    );
    await client.query('DELETE FROM arret WHERE ligne_id = $1', [ligneId]);
  } else {
    const r = await client.query<{ id: string }>(
      `INSERT INTO ligne (ville_id, nom, sens, trace, longueur_m, tarif_dh, tarif_nuit_dh)
       VALUES ($1, $2, $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326),
               round(ST_Length(ST_SetSRID(ST_GeomFromGeoJSON($4), 4326)::geography)), $5, NULL)
       RETURNING id`,
      [villeId, l.nom, l.sens, geojson, l.tarifDh],
    );
    ligneId = r.rows[0].id;
  }

  // abscisse_m = position de l'arrêt le long du tracé, en mètres depuis le départ. 5B-bis :
  // projeter_sur_ligne cherche chaque arrêt après le précédent (un tracé qui emprunte deux fois
  // la même avenue ne place pas un arrêt sur le mauvais passage), au premier passage.
  let precedente = 0;
  for (const a of [...l.arrets].sort((x, y) => x.ordre - y.ordre)) {
    const r = await client.query<{ abscisse_m: number }>(
      `INSERT INTO arret (ligne_id, nom, position, ordre, abscisse_m)
       SELECT $1, $2, g.geom, $5, round(pr.abscisse_m)
         FROM (SELECT ST_SetSRID(ST_MakePoint($3, $4), 4326) AS geom) g,
              projeter_sur_ligne($1, g.geom, $6) pr
       RETURNING abscisse_m`,
      [ligneId, a.nom, a.lon, a.lat, a.ordre, precedente],
    );
    precedente = r.rows[0].abscisse_m;
  }
  return { id: ligneId, cree: existante.rows.length === 0 };
}
