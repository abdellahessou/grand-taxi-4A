/*
 * Déplacement le long d'un tracé (fonctions pures). Le simulateur calcule lui-même la position
 * à une abscisse donnée, comme le ferait le GPS d'un téléphone : le serveur, lui, recalcule
 * l'abscisse avec PostGIS à partir de la position reçue.
 */

export interface Coord {
  lon: number;
  lat: number;
}

const RAYON_TERRE_M = 6_371_008.8;

export function distanceM(a: Coord, b: Coord): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * RAYON_TERRE_M * Math.asin(Math.sqrt(h));
}

/** Abscisses cumulées (m) de chaque sommet du tracé ; la dernière est la longueur. */
export function abscisses(trace: Coord[]): number[] {
  const res = [0];
  for (let i = 1; i < trace.length; i++) res.push(res[i - 1] + distanceM(trace[i - 1], trace[i]));
  return res;
}

/** Point du tracé à l'abscisse m (bornée à [0, longueur]), par interpolation linéaire. */
export function pointA(trace: Coord[], cumul: number[], m: number): Coord {
  const longueur = cumul[cumul.length - 1];
  const x = Math.min(Math.max(m, 0), longueur);
  let i = 1;
  while (i < cumul.length - 1 && cumul[i] < x) i++;
  const segment = cumul[i] - cumul[i - 1];
  const t = segment === 0 ? 0 : (x - cumul[i - 1]) / segment;
  return {
    lon: trace[i - 1].lon + t * (trace[i].lon - trace[i - 1].lon),
    lat: trace[i - 1].lat + t * (trace[i].lat - trace[i - 1].lat),
  };
}

/**
 * Abscisse (m) du point du tracé le plus proche de p. Le serveur renvoie ses propres abscisses
 * (PostGIS) ; le taxi simulé reprojette les points de prise en charge et de dépose sur son
 * tracé local pour s'arrêter exactement dessus. Projection plane locale : les segments font
 * quelques centaines de mètres, l'écart avec une projection géodésique est négligeable.
 */
export function projeter(trace: Coord[], cumul: number[], p: Coord): number {
  const kx = Math.cos((p.lat * Math.PI) / 180);
  let meilleure = { d2: Infinity, m: 0 };
  for (let i = 1; i < trace.length; i++) {
    const ax = (trace[i - 1].lon - p.lon) * kx;
    const ay = trace[i - 1].lat - p.lat;
    const bx = (trace[i].lon - p.lon) * kx;
    const by = trace[i].lat - p.lat;
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2));
    const x = ax + t * dx;
    const y = ay + t * dy;
    const d2 = x * x + y * y;
    if (d2 < meilleure.d2) {
      meilleure = { d2, m: cumul[i - 1] + t * (cumul[i] - cumul[i - 1]) };
    }
  }
  return meilleure.m;
}

/** Conversion locale degrés → mètres (projection plane autour de la latitude de ref). */
function versMetres(ref: Coord): { kx: number; ky: number } {
  const ky = (Math.PI / 180) * RAYON_TERRE_M;
  return { kx: ky * Math.cos((ref.lat * Math.PI) / 180), ky };
}

/**
 * 6-C : distance (m) de p au tracé entier, en projection plane locale. Sert à vérifier qu'une
 * destination tirée hors corridor l'est vraiment (HR-23) et qu'un détour de déviation passe
 * assez loin de toute la ligne, pas seulement du segment de départ.
 */
export function distanceAuTrace(trace: Coord[], p: Coord): number {
  const { kx, ky } = versMetres(p);
  let min = Infinity;
  for (let i = 1; i < trace.length; i++) {
    const ax = (trace[i - 1].lon - p.lon) * kx;
    const ay = (trace[i - 1].lat - p.lat) * ky;
    const dx = (trace[i].lon - p.lon) * kx - ax;
    const dy = (trace[i].lat - p.lat) * ky - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2));
    min = Math.min(min, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return min;
}

/**
 * 6-C : point à d mètres du tracé, perpendiculairement à sa direction à l'abscisse m, du côté
 * gauche (cote = 1) ou droit (cote = −1). La direction est prise entre m − 20 et m + 20 m.
 */
export function decaler(
  trace: Coord[],
  cumul: number[],
  m: number,
  d: number,
  cote: 1 | -1,
): Coord {
  const p = pointA(trace, cumul, m);
  const a = pointA(trace, cumul, m - 20);
  const b = pointA(trace, cumul, m + 20);
  const { kx, ky } = versMetres(p);
  const dx = (b.lon - a.lon) * kx;
  const dy = (b.lat - a.lat) * ky;
  const n = Math.hypot(dx, dy) || 1;
  // Normale à gauche de la direction (dx, dy) : (−dy, dx).
  return { lon: p.lon + (cote * -dy * d) / n / kx, lat: p.lat + (cote * dx * d) / n / ky };
}
