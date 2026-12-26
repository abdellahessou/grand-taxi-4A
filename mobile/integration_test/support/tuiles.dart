import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/carte/carte_lignes.dart';

/// Vrai seulement pour une tuile du fond de carte qui ne se charge pas : erreur du service
/// d'images de Flutter, avec l'adresse du serveur de tuiles. Toute autre erreur (API, autre
/// image, exception de l'app) reste une erreur et fait échouer le test.
bool erreurDeTuile(FlutterErrorDetails d) =>
    d.library == 'image resource service' &&
    '${d.exception}'.contains('https://${Uri.parse(urlTuilesOsm).host}/');

/// Les tests ne dépendent pas d'Internet : sans tuiles, la carte garde un fond gris, et le
/// tracé, les arrêts et le taxi restent dessinés. À appeler au début de chaque cas : le cadre de
/// test pose son propre traitement avant chaque cas et le retire après.
void ignorerErreursDeTuiles() {
  final duTest = FlutterError.onError;
  var ignorees = 0;
  FlutterError.onError = (d) {
    if (erreurDeTuile(d)) {
      if (ignorees++ == 0) debugPrint('[tuiles] fond de carte injoignable : ${d.exception}');
    } else {
      duTest?.call(d);
    }
  };
  // Les tuiles encore attendues se terminent dans ce cas, pas au début du suivant.
  addTearDown(() async {
    final fin = DateTime.now().add(const Duration(seconds: 30));
    while (PaintingBinding.instance.imageCache.pendingImageCount > 0 &&
        DateTime.now().isBefore(fin)) {
      await Future<void>.delayed(const Duration(milliseconds: 200));
    }
    if (ignorees > 0) debugPrint('[tuiles] $ignorees erreurs de tuiles ignorées');
  });
}
