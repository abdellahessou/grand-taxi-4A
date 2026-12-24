import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../integration_test/support/tuiles.dart';

/// Les tests de bout en bout ignorent les tuiles qui ne se chargent pas, et rien d'autre.
void main() {
  FlutterErrorDetails erreur(Object exception, [String service = 'image resource service']) =>
      FlutterErrorDetails(exception: exception, library: service);
  Exception injoignable(String adresse) =>
      Exception('ClientException with SocketException: Failed host lookup, uri=$adresse');
  const tuile = 'https://tile.openstreetmap.org/13/3940/3272.png';

  test('tuile OpenStreetMap injoignable ou refusée : ignorée', () {
    expect(erreurDeTuile(erreur(injoignable(tuile))), isTrue);
    final refus = NetworkImageLoadException(statusCode: 429, uri: Uri.parse(tuile));
    expect(erreurDeTuile(erreur(refus)), isTrue);
  });

  test('toute autre erreur reste une erreur', () {
    for (final adresse in [
      'https://exemple.ma/photo.png',
      'http://10.0.2.2:3101/reservations',
      'https://exemple.ma/?u=tile.openstreetmap.org',
      'https://tile.openstreetmap.org.exemple.ma/1.png',
    ]) {
      expect(erreurDeTuile(erreur(injoignable(adresse))), isFalse, reason: adresse);
    }
    // Même adresse, mais hors du service d'images (exception de l'app ou d'un widget).
    expect(erreurDeTuile(erreur(injoignable(tuile), 'widgets library')), isFalse);
    expect(erreurDeTuile(erreur(StateError('Bad state'))), isFalse);
  });

  testWidgets('une autre erreur atteint toujours le cadre de test', (tester) async {
    ignorerErreursDeTuiles();
    FlutterError.reportError(erreur(injoignable(tuile)));
    expect(tester.takeException(), isNull);
    FlutterError.reportError(erreur(injoignable('https://exemple.ma/photo.png')));
    expect(tester.takeException(), isNotNull);
    FlutterError.reportError(erreur(StateError('Bad state'), 'widgets library'));
    expect(tester.takeException(), isStateError);
  });
}
