import { analyserGeojson, lireBbox } from '../../scripts/importer-geojson';

function collection(points: object[], props: object = {}) {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [
            [-6.85, 34.0],
            [-6.86, 33.98],
            [-6.87, 33.96],
          ],
        },
        properties: {
          ligne: 'Agdal → Hay Riad',
          sens: 'aller',
          ville: 'Rabat',
          tarif_dh: 6,
          ...props,
        },
      },
      ...points,
    ],
  };
}

const point = (properties: object, coordinates = [-6.86, 33.98]) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties,
});

describe('analyserGeojson', () => {
  it('garde depart, arret et arrivee, ignore montee et descente', () => {
    const l = analyserGeojson(
      collection([
        point({ type: 'arrivee', nom: 'Hay Riad', ordre: 3 }),
        point({ type: 'depart', nom: 'Station Agdal', ordre: 1 }),
        point({ type: 'montee', heure: '08:37', nb_passagers: 1 }),
        point({ type: 'arret', nom: 'Souissi', ordre: 2 }),
        point({ type: 'descente', heure: '08:40', nb_passagers: 2 }),
      ]),
    );
    expect(l.arrets.map((a) => a.nom)).toEqual(['Station Agdal', 'Souissi', 'Hay Riad']);
    expect(l.sens).toBe('ALLER');
    expect(l.tarifDh).toBe(6);
    expect(l.coordonnees).toHaveLength(3);
  });

  it('6-B : lit le tarif de nuit facultatif, refuse un tarif de nuit qui n’est pas un nombre', () => {
    expect(analyserGeojson(collection([])).tarifNuitDh).toBeUndefined();
    expect(analyserGeojson(collection([], { tarif_nuit_dh: 9 })).tarifNuitDh).toBe(9);
    expect(analyserGeojson(collection([], { tarif_nuit_dh: null })).tarifNuitDh).toBeUndefined();
    expect(() => analyserGeojson(collection([], { tarif_nuit_dh: '9' }))).toThrow(/tarif_nuit_dh/);
  });

  it('refuse un sens inconnu', () => {
    expect(() => analyserGeojson(collection([], { sens: 'circulaire' }))).toThrow(/sens/);
  });

  it('refuse un type de point inconnu', () => {
    expect(() =>
      analyserGeojson(collection([point({ type: 'station', nom: 'X', ordre: 1 })])),
    ).toThrow(/type de point inconnu/);
  });

  it('refuse un fichier sans tracé', () => {
    expect(() => analyserGeojson({ type: 'FeatureCollection', features: [] })).toThrow(
      /LineString/,
    );
  });

  it('refuse un arrêt sans ordre', () => {
    expect(() => analyserGeojson(collection([point({ type: 'arret', nom: 'Souissi' })]))).toThrow(
      /arrêt incomplet/,
    );
  });
});

describe('lireBbox', () => {
  it('lit minLon,minLat,maxLon,maxLat', () => {
    expect(lireBbox('-6.98,33.88,-6.72,34.08')).toEqual([-6.98, 33.88, -6.72, 34.08]);
  });

  it('refuse un rectangle inversé ou incomplet', () => {
    expect(() => lireBbox('-6.72,33.88,-6.98,34.08')).toThrow();
    expect(() => lireBbox('1,2,3')).toThrow();
    expect(() => lireBbox(undefined)).toThrow();
  });
});
