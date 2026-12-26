import 'package:flutter/widgets.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:latlong2/latlong.dart';

import 'banc.dart';

const _marqueur = Key('marqueur-taxi');

extension Mesures on Banc {
  /// Point où le taxi est dessiné en ce moment, null s'il n'est pas dans la partie visible.
  LatLng? _taxiAffiche() {
    if (find.byKey(_marqueur).evaluate().isEmpty) return null;
    for (final c in find.byType(MarkerLayer).evaluate()) {
      for (final m in (c.widget as MarkerLayer).markers) {
        if (m.key == _marqueur) return m.point;
      }
    }
    return null;
  }

  /// Durée d'un message au pilote : c'est l'erreur de mesure possible (voir mesures.ts).
  Future<void> mesurerAllerRetour() async {
    final ms = <int>[];
    for (var i = 0; i < 20; i++) {
      final chrono = Stopwatch()..start();
      await commander('identite');
      ms.add(chrono.elapsedMilliseconds);
    }
    await commander('mesure-aller-retour', {'ms': ms});
  }

  /// Regarde l'écran image par image et prévient le pilote dès que le taxi a bougé, jusqu'à ce
  /// que la mesure soit finie. Faux si [limite] est dépassée.
  Future<bool> suivreTaxi(
    WidgetTester tester, {
    required Duration limite,
    bool Function()? reconnecte,
  }) async {
    final fin = DateTime.now().add(limite);
    LatLng? avant;
    var annoncee = false;
    while (DateTime.now().isBefore(fin)) {
      await tester.pump(const Duration(milliseconds: 16));
      if (!annoncee && (reconnecte?.call() ?? false)) {
        annoncee = true;
        await commander('mesure-reconnectee');
      }
      final p = _taxiAffiche();
      if (p == null || p == avant) continue;
      avant = p; // l'image est dessinée : pump() est revenu
      final r = await commander('mesure-vue', {'lat': p.latitude, 'lon': p.longitude});
      if (r['finie'] == true) return true;
    }
    return false;
  }

  /// Laisse l'app vivre pendant [duree].
  Future<void> laisserVivre(WidgetTester tester, Duration duree) async {
    final fin = DateTime.now().add(duree);
    while (DateTime.now().isBefore(fin)) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }
}
