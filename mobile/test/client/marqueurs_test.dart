import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/client/widgets.dart';
import 'package:grand_taxi/l10n/app_localizations.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_client.dart';
import '../support/doublures.dart';

/// Marqueurs du client et du taxi : lisibles, placés au bon endroit et lus par un lecteur
/// d'écran.
void main() {
  const centre = LatLng(33.97, -6.85);
  const cleClient = Key('marqueur-client');
  final taxi = find.byKey(const Key('marqueur-taxi'));

  /// Carte centrée sur [centre] : ce point est donc au milieu de l'écran.
  Future<void> dessiner(WidgetTester tester, List<Marker> marqueurs) => tester.pumpWidget(
    MaterialApp(
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: FlutterMap(
        options: const MapOptions(initialCenter: centre, initialZoom: 15),
        children: [MarkerLayer(markers: marqueurs)],
      ),
    ),
  );

  testWidgets('sur sa tige, la pointe est exactement sur la position du client', (tester) async {
    await dessiner(tester, [marqueurClient(centre, key: cleClient, surTige: true)]);
    final milieu = tester.getCenter(find.byType(FlutterMap));
    final rect = tester.getRect(find.byKey(cleClient));
    expect(rect.bottomCenter.dx, moreOrLessEquals(milieu.dx, epsilon: 0.5));
    expect(rect.bottomCenter.dy, moreOrLessEquals(milieu.dy, epsilon: 0.5));
    // Le rond est au-dessus : le point de prise en charge (20 px) n'est pas caché.
    expect(tester.getCenter(find.byIcon(Icons.person)).dy, lessThan(milieu.dy - 20));
  });

  testWidgets('sans tige, le rond de 32 px est centré sur la position', (tester) async {
    await dessiner(tester, [marqueurClient(centre, key: cleClient)]);
    final rect = tester.getRect(find.byKey(cleClient));
    final milieu = tester.getCenter(find.byType(FlutterMap));
    expect(rect.size, const Size(32, 32));
    expect((rect.center - milieu).distance, lessThan(0.5));
  });

  testWidgets('taxi : icône et numéro entiers, même avec un numéro long', (tester) async {
    for (final numero in ['7', '142', 'RABAT-AGDAL-1234567890']) {
      await dessiner(tester, [marqueurTaxi(centre, numero)]);
      expect(tester.takeException(), isNull, reason: numero);
      final cadre = tester.getRect(taxi);
      final texte = tester.getRect(find.text(numero));
      final icone = tester.getRect(find.byIcon(Icons.local_taxi));
      for (final r in [texte, icone]) {
        expect(r.left, greaterThanOrEqualTo(cadre.left), reason: numero);
        expect(r.right, lessThanOrEqualTo(cadre.right), reason: numero);
      }
      expect(icone.right, lessThanOrEqualTo(texte.left), reason: 'icône à gauche du numéro');
    }
  });

  testWidgets('textes pour les lecteurs d’écran', (tester) async {
    final semantique = tester.ensureSemantics();
    await dessiner(tester, [
      marqueurClient(centre, key: cleClient),
      marqueurTaxi(const LatLng(33.975, -6.85), '142'),
    ]);
    expect(find.bySemanticsLabel('Votre position'), findsOneWidget);
    expect(find.bySemanticsLabel('Taxi n° 142'), findsOneWidget);
    semantique.dispose();
  });

  testWidgets('page de suivi : le taxi est dessiné au-dessus du client', (tester) async {
    final app = AppClientSimulee(
      (r) => switch ((r.method, r.path)) {
        ('GET', '/lignes') => const ReponseSimulee(200, [ligneApi]),
        ('GET', '/lignes/l-1') => const ReponseSimulee(200, ligneApi),
        ('GET', '/parametres/publics') => const ReponseSimulee(200, {'corridor_m': 300}),
        ('GET', '/reservations/courante') => ReponseSimulee(200, reservationApi(etat: 'ACCEPTEE')),
        _ => const ReponseSimulee(404),
      },
    );
    await app.demarrer(tester);
    app.position.bouger(const LatLng(33.995, -6.85));
    app.prise.pousser('taxi:position', {
      'serviceId': 's-1',
      'lat': 33.995,
      'lon': -6.85,
      'vitesse': 30,
      'abscisse': 500,
      'recuLe': 0,
      'etatPosition': 'ok',
    });
    await tester.pumpAndSettle();
    expect(find.byKey(cleClient), findsOneWidget);
    expect(taxi, findsOneWidget);
    final cles = tester
        .widgetList<MarkerLayer>(find.byType(MarkerLayer))
        .expand((c) => c.markers)
        .map((m) => m.key)
        .toList();
    expect(cles.last, const Key('marqueur-taxi'), reason: 'dernier dessiné, donc au-dessus');
    expect(cles.indexOf(cleClient), lessThan(cles.length - 1));
  });
}
