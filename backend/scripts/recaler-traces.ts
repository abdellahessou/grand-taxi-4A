import fs from 'node:fs';
import path from 'node:path';
import { analyserGeojson } from './importer-geojson';

type Position = [number, number];

interface FeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: string;
    geometry: { type: string; coordinates: unknown };
    properties: unknown;
  }[];
}

/** Distance à vol d'oiseau en mètres (formule de haversine), pour comparer les longueurs. */
export function distanceM(a: Position, b: Position): number {
  const R = 6371008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function longueurM(coords: Position[]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) total += distanceM(coords[i - 1], coords[i]);
  return total;
}

/**
 * R2 : l'itinéraire passe seulement par les arrêts (depart, arret, arrivee) dans l'ordre.
 * Les points montee et descente sont des observations simulées, peut-être hors chaussée.
 */
export function construireUrlOsrm(baseUrl: string, arrets: Position[]): string {
  const points = arrets.map(([lon, lat]) => `${lon},${lat}`).join(';');
  return `${baseUrl.replace(/\/+$/, '')}/route/v1/driving/${points}?overview=full&geometries=geojson`;
}

/**
 * Remplace les coordonnées du LineString et ne touche à rien d'autre (points, propriétés).
 * R3 : OSRM colle le départ et l'arrivée à la route la plus proche ; on remet les
 * coordonnées exactes des deux arrêts aux extrémités pour que la première abscisse reste 0
 * et la dernière égale à la longueur du tracé.
 */
export function remplacerTrace(
  fc: FeatureCollection,
  route: Position[],
  depart: Position,
  arrivee: Position,
): FeatureCollection {
  const coords = [...route];
  if (distanceM(coords[0], depart) > 0.5) coords.unshift(depart);
  if (distanceM(coords[coords.length - 1], arrivee) > 0.5) coords.push(arrivee);
  const copie = structuredClone(fc);
  const trace = copie.features.find((f) => f.geometry?.type === 'LineString');
  if (!trace) throw new Error('LineString introuvable');
  trace.geometry.coordinates = coords;
  return copie;
}

interface ReponseOsrm {
  code: string;
  message?: string;
  routes?: { distance: number; geometry: { coordinates: Position[] } }[];
}

async function recalerFichier(chemin: string, osrmUrl: string) {
  const fc = JSON.parse(fs.readFileSync(chemin, 'utf8')) as FeatureCollection;
  const ligne = analyserGeojson(fc, path.basename(chemin));
  const arrets = ligne.arrets.map((a) => [a.lon, a.lat] as Position);
  if (arrets.length < 2) throw new Error(`${chemin} : au moins un départ et une arrivée attendus`);

  const reponse = await fetch(construireUrlOsrm(osrmUrl, arrets));
  const corps = (await reponse.json()) as ReponseOsrm;
  if (!reponse.ok || corps.code !== 'Ok' || !corps.routes?.length) {
    throw new Error(`${chemin} : OSRM a répondu ${corps.code} ${corps.message ?? ''}`);
  }

  const nouveau = remplacerTrace(
    fc,
    corps.routes[0].geometry.coordinates,
    arrets[0],
    arrets[arrets.length - 1],
  );
  // R1 : on réécrit le fichier en place ; Git garde l'ancienne version.
  fs.writeFileSync(chemin, `${JSON.stringify(nouveau, null, 2)}\n`, 'utf8');

  const proprietes = fc.features.find((f) => f.geometry?.type === 'LineString')?.properties as {
    longueur_km?: number;
  };
  return {
    ligne: ligne.nom,
    avantKm: longueurM(ligne.coordonnees) / 1000,
    apresKm:
      longueurM(
        nouveau.features.find((f) => f.geometry.type === 'LineString')!.geometry
          .coordinates as Position[],
      ) / 1000,
    // R4 : longueur_km reste la valeur de l'étude simulée, on l'affiche pour comparaison.
    etudeKm: proprietes?.longueur_km,
  };
}

async function main(): Promise<void> {
  const osrmUrl = process.env.OSRM_URL;
  if (!osrmUrl) throw new Error('OSRM_URL manquante (voir .env.example)');
  const dossier = process.argv[2] ?? path.join(__dirname, '..', 'data', 'geojson');
  const fichiers = fs
    .readdirSync(dossier)
    .filter((f) => f.endsWith('.geojson'))
    .sort();
  const resultats = [];
  for (const f of fichiers) {
    const r = await recalerFichier(path.join(dossier, f), osrmUrl);
    resultats.push({
      ligne: r.ligne,
      'avant (km)': r.avantKm.toFixed(2),
      'après OSRM (km)': r.apresKm.toFixed(2),
      'étude (km)': r.etudeKm ?? '',
    });
  }
  console.table(resultats);
  console.log('Relancer ensuite : npm run importer:geojson');
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
