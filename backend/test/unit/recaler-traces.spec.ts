import { construireUrlOsrm, longueurM, remplacerTrace } from '../../scripts/recaler-traces';

const fc = {
  type: 'FeatureCollection' as const,
  features: [
    {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [-6.85, 34.0],
          [-6.87, 33.96],
        ],
      },
      properties: { ligne: 'Agdal → Hay Riad', longueur_km: 6.1 },
    },
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-6.86, 33.98] },
      properties: { type: 'montee', nb_passagers: 1 },
    },
  ],
};

describe('construireUrlOsrm', () => {
  it("enchaîne les arrêts dans l'ordre, en lon,lat", () => {
    expect(
      construireUrlOsrm('http://localhost:5000/', [
        [-6.8505, 33.999],
        [-6.8605, 33.983],
        [-6.872, 33.959],
      ]),
    ).toBe(
      'http://localhost:5000/route/v1/driving/-6.8505,33.999;-6.8605,33.983;-6.872,33.959?overview=full&geometries=geojson',
    );
  });
});

describe('remplacerTrace', () => {
  const route: [number, number][] = [
    [-6.8501, 33.9991],
    [-6.86, 33.98],
    [-6.8719, 33.9592],
  ];

  it("ajoute les coordonnées exactes du départ et de l'arrivée aux extrémités (R3)", () => {
    const r = remplacerTrace(fc, route, [-6.8505, 33.999], [-6.872, 33.959]);
    expect(r.features[0].geometry.coordinates).toEqual([
      [-6.8505, 33.999],
      ...route,
      [-6.872, 33.959],
    ]);
  });

  it("n'ajoute rien quand OSRM part déjà exactement de l'arrêt", () => {
    const r = remplacerTrace(fc, route, route[0], route[2]);
    expect(r.features[0].geometry.coordinates).toEqual(route);
  });

  it("garde les points et les propriétés, sans modifier l'original", () => {
    const r = remplacerTrace(fc, route, [-6.8505, 33.999], [-6.872, 33.959]);
    expect(r.features[0].properties).toEqual(fc.features[0].properties);
    expect(r.features[1]).toEqual(fc.features[1]);
    expect(fc.features[0].geometry.coordinates).toHaveLength(2);
  });
});

describe('longueurM', () => {
  it('mesure environ 111 km pour un degré de latitude', () => {
    expect(
      longueurM([
        [0, 0],
        [0, 1],
      ]),
    ).toBeGreaterThan(111000);
    expect(
      longueurM([
        [0, 0],
        [0, 1],
      ]),
    ).toBeLessThan(111300);
  });
});
