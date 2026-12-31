import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/client/geometrie.dart';
import 'package:grand_taxi/modeles/ligne.dart';
import 'package:latlong2/latlong.dart';

/// EF-84 : l'app dit « ce taxi vous a dépassé » en comparant l'abscisse du client, calculée sur
/// le téléphone, à celle du taxi, calculée par l'API. Les deux calculs doivent donc donner la
/// même valeur. 41 points par ligne, jusqu'à 180 m du tracé, sur les 4 vraies lignes ; trois
/// tracés passent deux fois sur la même avenue. Valeurs attendues : projeter_sur_ligne (PostGIS).
void main() {
  final reference =
      jsonDecode(File('test/support/projections_postgis.json').readAsStringSync()) as List<Object?>;

  for (final brut in reference.cast<Map<String, dynamic>>()) {
    test('abscisseSurLigne = PostGIS sur ${brut['fichier']}', () {
      final geo = jsonDecode(
        File('../backend/data/geojson/${brut['fichier']}.geojson').readAsStringSync(),
      );
      final trace =
          ((geo as Map)['features'] as List)
                  .map((f) => (f as Map)['geometry'] as Map)
                  .firstWhere((g) => g['type'] == 'LineString')['coordinates']
              as List;
      final ligne = LigneDetail(
        resume: LigneResume(
          id: 'l',
          nom: 'l',
          sens: 'ALLER',
          longueurM: brut['longueurM'] as int,
          tarifDh: 6,
        ),
        trace: trace.map(coordonnee).toList(),
        arrets: const [],
      );
      final points = (brut['points'] as List).cast<List<dynamic>>();
      expect(points, hasLength(41));
      for (final [lon, lat, abscisse, distance] in points.map((p) => p.cast<num>())) {
        final r = abscisseSurLigne(LatLng(lat.toDouble(), lon.toDouble()), ligne);
        expect(r.abscisseM, closeTo(abscisse, 2), reason: 'abscisse de $lat, $lon');
        // 0,5 % : la Terre est une sphère ici, un ellipsoïde dans PostGIS.
        expect(r.distanceM, closeTo(distance, 1 + distance * 0.005), reason: 'distance $lat, $lon');
      }
    });
  }
}
