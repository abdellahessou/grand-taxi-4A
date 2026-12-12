import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/modeles/ligne.dart';
import 'package:grand_taxi/modeles/utilisateur.dart';

/// Réponse de GET /lignes/:id telle que la renvoie l'API (ST_AsGeoJSON : [lon, lat]).
const detailApi = {
  'id': 'l-1',
  'nom': 'Agdal → Hay Riad',
  'sens': 'ALLER',
  'ville': 'Rabat',
  'longueurM': 7350,
  'tarifDh': 7,
  'tarifNuitDh': null,
  'active': true,
  'trace': {
    'type': 'LineString',
    'coordinates': [
      [-6.8512, 33.9991],
      [-6.8601, 33.9862],
      [-6.8754, 33.9583],
    ],
  },
  'arrets': [
    {
      'id': 'a-2',
      'nom': 'Hay Riad',
      'ordre': 2,
      'abscisseM': 7350,
      'position': {
        'type': 'Point',
        'coordinates': [-6.8754, 33.9583],
      },
    },
    {
      'id': 'a-1',
      'nom': 'Station Agdal',
      'ordre': 1,
      'abscisseM': 0,
      'position': {
        'type': 'Point',
        'coordinates': [-6.8512, 33.9991],
      },
    },
  ],
};

void main() {
  test('LigneDetail : GeoJSON [lon, lat] converti en LatLng(lat, lon), arrêts dans l’ordre', () {
    final l = LigneDetail.fromJson(detailApi);
    expect(l.resume.nom, 'Agdal → Hay Riad');
    expect(l.resume.tarifDh, 7.0);
    expect(l.trace.first.latitude, 33.9991);
    expect(l.trace.first.longitude, -6.8512);
    expect(l.arrets.map((a) => a.nom), ['Station Agdal', 'Hay Riad']);
    expect(l.arrets.last.position.latitude, 33.9583);
  });

  test('LigneDetail : un tracé qui n’est pas une LineString est refusé clairement', () {
    final faux = {
      ...detailApi,
      'trace': {'type': 'Point', 'coordinates': <Object>[]},
    };
    expect(() => LigneDetail.fromJson(faux), throwsA(isA<FormatException>()));
  });

  test('Utilisateur : champ manquant ou mal typé refusé avec son nom', () {
    expect(
      () => Utilisateur.fromJson({'id': 'u', 'telephone': '+212600000000', 'role': 3}),
      throwsA(isA<FormatException>().having((e) => e.message, 'message', contains('role'))),
    );
  });

  test('Utilisateur : aller-retour JSON (stockage de la session)', () {
    const u = Utilisateur(id: 'u-1', telephone: '+212610000001', role: 'CLIENT');
    expect(Utilisateur.fromJson(u.toJson()), u);
  });
}
