import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/app/app.dart';
import 'package:grand_taxi/chauffeur/widgets_chauffeur.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/temps_reel/client_temps_reel.dart';
import 'package:grand_taxi/temps_reel/temps_reel_providers.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/banc.dart';
import 'support/mesures.dart';

/// ENF-06 quand le réseau du chauffeur est coupé : « npm run test:e2e -- --mesures oui »
/// (backend/). Une seule app tourne à la fois : le client est joué par le pilote, qui reçoit
/// les positions par WebSocket.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final banc = Banc(Saveur.chauffeur);
  Finder cle(String k) => find.byKey(Key(k));

  setUpAll(banc.verifier);
  tearDownAll(() => banc.commander('mesures-bilan'));

  for (final (nom, dureeS) in [
    ('App chauffeur, coupures courtes', 5),
    ('App chauffeur, coupures longues', 60),
  ]) {
    testWidgets('ENF-06, $nom', (tester) async {
      await banc.connecter(tester, scenario: () => banc.commander('gps', {'m': 2600}));
      await tester.toucher(find.text('Agdal → Hay Riad'));
      final demarrer = cle('bouton-demarrer');
      await tester.attendreQue(
        () async => tester.widget<GrosBouton>(demarrer).surAppui != null,
        quoi: 'véhicule chargé',
      );
      await tester.toucher(demarrer);
      await tester.attendre(cle('bouton-fin-service'));
      await tester.pendant(
        banc.commander('client-reserve', {'depuisM': 4700, 'versM': 5231, 'nbPlaces': 1}),
      );
      await tester.toucher(cle('bouton-accepter'));
      await tester.attendre(cle('bouton-a-bord'));
      await banc.commander('rouler-en-fond', {'deM': 2600, 'versM': 4550, 'kmh': 12});

      final app = ProviderScope.containerOf(tester.element(find.byType(GrandTaxiApp)));
      for (var i = 0; i < 5; i++) {
        await banc.laisserVivre(tester, const Duration(seconds: 7));
        await banc.commander('couper-reseau');
        await banc.attendreTempsReel(tester, connecte: false);
        await banc.laisserVivre(tester, Duration(seconds: dureeS));
        await banc.commander('mesure-retour', {'nom': nom, 'dureeS': dureeS});
        final fin = DateTime.now().add(const Duration(seconds: 60));
        var annoncee = false;
        // Le pilote date lui-même la position reçue ; ici on date seulement la reconnexion.
        while (DateTime.now().isBefore(fin)) {
          await tester.pump(const Duration(milliseconds: 16));
          if (!annoncee && app.read(etatTempsReelProvider) == EtatTempsReel.connecte) {
            annoncee = true;
            await banc.commander('mesure-reconnectee');
          }
          if (annoncee && (await banc.commander('mesure-attend'))['attend'] == false) break;
        }
        await banc.commander('mesure-clore');
      }
    }, timeout: const Timeout(Duration(minutes: 20)));
  }
}
