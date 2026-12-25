import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/app/app.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/l10n/app_localizations_fr.dart';
import 'package:grand_taxi/temps_reel/client_temps_reel.dart';
import 'package:grand_taxi/temps_reel/temps_reel_providers.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/banc.dart';
import 'support/mesures.dart';

/// ENF-03 et ENF-06 dans l'app client : « npm run test:e2e -- --mesures oui » (backend/).
/// Ce fichier mesure, il ne juge pas : un délai trop long n'est pas un échec du test.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final banc = Banc(Saveur.client);
  final t = AppLocalizationsFr();
  const limite = Timeout(Duration(minutes: 20));

  setUpAll(banc.verifier);
  tearDownAll(() => banc.commander('mesures-bilan'));

  /// Client à 4 700 m de la station Agdal ; le taxi n° 901 part 850 m avant lui et envoie une
  /// position toutes les 5 s (ENF-04). Il reste dans la partie visible de la carte.
  Future<void> suivreUnTaxi(
    WidgetTester tester, {
    required double kmh,
    bool taxiSurRelais = false,
  }) async {
    await banc.connecter(
      tester,
      scenario: () =>
          banc.commander('taxi', {'clientM': 4700, 'taxiM': 3850, 'viaRelais': taxiSurRelais}),
    );
    final destination = find.byKey(const Key('champ-destination'));
    await tester.attendre(destination);
    await tester.attendre(find.text('Agdal → Hay Riad'));
    await tester.enterText(destination, 'annakhil');
    await tester.toucher(find.text('Avenue Annakhil'));
    final voir = find.byKey(const Key('bouton-voir-taxis'));
    await tester.attendreQue(
      () async => tester.widget<FilledButton>(voir).onPressed != null,
      quoi: 'position GPS du client',
    );
    await tester.toucher(voir);
    await tester.toucher(find.byKey(const Key('taxi-901')));
    await tester.toucher(find.byKey(const Key('bouton-demander')));
    await tester.attendre(find.text(t.attenteTitre));
    await banc.commander('taxi-agit', {'action': 'accepter'});
    await tester.attendre(find.byKey(const Key('titre-suivi')));
    await tester.attendre(find.byKey(const Key('marqueur-taxi')));
    await banc.commander('taxi-avance', {'versM': 4580, 'kmh': kmh});
  }

  bool connecte() => _etat() == EtatTempsReel.connecte;

  for (final (nom, delaiMs, variationMs) in [('Réseau normal', 0, 0), ('Réseau lent', 500, 300)]) {
    testWidgets('ENF-03, $nom : 50 positions', (tester) async {
      await suivreUnTaxi(tester, kmh: 9, taxiSurRelais: true);
      await banc.mesurerAllerRetour();
      await banc.commander('reseau', {'delaiMs': delaiMs, 'variationMs': variationMs});
      await banc.laisserVivre(tester, const Duration(seconds: 6));
      await banc.commander('mesure-serie', {'nom': nom, 'nb': 50});
      final finie = await banc.suivreTaxi(tester, limite: const Duration(minutes: 6));
      await banc.commander('reseau', {'delaiMs': 0, 'variationMs': 0});
      expect(finie, isTrue, reason: 'la série n’est pas allée au bout');
    }, timeout: limite);
  }

  for (final (nom, dureeS, kmh) in [
    ('App client, coupures courtes', 5, 9.0),
    ('App client, coupures longues', 60, 5.0),
  ]) {
    testWidgets('ENF-06, $nom', (tester) async {
      await suivreUnTaxi(tester, kmh: kmh);
      for (var i = 0; i < 5; i++) {
        await banc.laisserVivre(tester, const Duration(seconds: 7));
        await banc.commander('couper-reseau');
        await banc.attendreTempsReel(tester, connecte: false);
        await banc.laisserVivre(tester, Duration(seconds: dureeS));
        await banc.commander('mesure-retour', {'nom': nom, 'dureeS': dureeS});
        await banc.suivreTaxi(tester, limite: const Duration(seconds: 60), reconnecte: connecte);
        await banc.commander('mesure-clore');
      }
    }, timeout: limite);
  }
}

EtatTempsReel _etat() =>
    ProviderScope.containerOf(find.byType(GrandTaxiApp).evaluate().single)
        .read(etatTempsReelProvider);
