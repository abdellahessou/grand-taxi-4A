import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/client/widgets.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/l10n/app_localizations_fr.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/banc.dart';

/// App client sur l'émulateur. À lancer avec « npm run test:e2e -- --app client » (backend/).
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final banc = Banc(Saveur.client);
  final t = AppLocalizationsFr();

  setUpAll(banc.verifier);

  /// Client à 4 700 m de la station Agdal, descente à l'arrêt Avenue Annakhil (531 m plus loin).
  /// [scenario] place le taxi et renvoie son numéro.
  Future<void> demander(
    WidgetTester tester, {
    required String scenario,
    required Map<String, Object?> params,
  }) async {
    late String numero;
    await banc.connecter(
      tester,
      scenario: () async {
        numero = (await banc.commander(scenario, params))['numeroTaxi'] as String;
      },
    );
    final destination = find.byKey(const Key('champ-destination'));
    await tester.attendre(destination);
    // Écran prêt : lignes chargées et GPS trouvé, avant de taper la destination.
    await tester.attendre(find.text('Agdal → Hay Riad'));
    await tester.attendre(find.text(t.departPosition));
    await tester.enterText(destination, 'annakhil');
    await tester.toucher(find.text('Avenue Annakhil'));
    final voir = find.byKey(const Key('bouton-voir-taxis'));
    await tester.attendreQue(
      () async => tester.widget<FilledButton>(voir).onPressed != null,
      quoi: 'position GPS du client',
    );
    await tester.toucher(voir);
    await tester.toucher(find.byKey(Key('taxi-$numero')));
    await tester.toucher(find.byKey(const Key('bouton-demander')));
    await tester.attendre(find.text(t.attenteTitre));
  }

  /// Cas d'échec : le taxi n° 901 n'agit que sur ordre du test.
  Future<void> demanderAuTaxiCommande(WidgetTester tester, {required int taxiM}) =>
      demander(tester, scenario: 'taxi', params: {'clientM': 4700, 'taxiM': taxiM});

  Future<void> accepter(WidgetTester tester) async {
    await banc.commander('taxi-agit', {'action': 'accepter'});
    await tester.attendre(find.byKey(const Key('titre-suivi')));
  }

  Future<List<Object?>> etatsVusParLeTaxi() async =>
      (await banc.commander('taxi-etats'))['etats'] as List<Object?>;

  testWidgets('parcours complet, de la recherche à la note', (tester) async {
    // Taxi du simulateur, 350 m derrière le client : la course tient en 3 minutes à vitesse réelle.
    await demander(tester, scenario: 'course-client', params: {'clientM': 4700, 'distanceM': 350});
    var r = await banc.reservation();
    expect(r['nbPlaces'], 1);
    expect(r['placesReservees'], 1, reason: 'la place est réservée dès la demande');

    // Acceptation, puis approche : l'écran de suivi remplace l'attente.
    await tester.attendre(find.byKey(const Key('titre-suivi')));
    expect(find.text(t.attenteTitre), findsNothing);
    await tester.attendre(find.text(t.suiviAuPoint('100')), limite: const Duration(seconds: 120));

    // À bord : le prix à payer s'affiche, avec le montant de l'API (RM-23).
    final prix = find.byKey(const Key('prix-a-payer'));
    await tester.attendre(find.text(t.suiviABord('100')), limite: const Duration(seconds: 60));
    await tester.attendre(prix);
    r = await banc.reservation();
    expect(r['etat'], 'A_BORD');
    expect(r['placesReservees'], 0, reason: 'la place réservée est devenue occupée');
    expect(tester.widget<Text>(prix).data, t.prixAPayer(dh((r['montantDh'] as num).toDouble())));

    // Dépose automatique à l'arrêt choisi (RM-06), puis note.
    await tester.attendre(find.text(t.finTitre), limite: const Duration(seconds: 180));
    expect(prix, findsOneWidget);
    await tester.toucher(find.byKey(const Key('etoile-5')));
    await tester.toucher(find.byKey(const Key('bouton-envoyer-note')));
    await tester.attendre(find.text(t.finNoteEnvoyee(5)));

    // La base de test raconte la même course que l'écran.
    r = await banc.reservation();
    expect(r['etat'], 'TERMINEE');
    expect(r['note'], 5);
    expect(r['transitions'], [
      'DEMANDEE:CLIENT',
      'ACCEPTEE:CHAUFFEUR',
      'EN_APPROCHE:SYSTEME',
      'A_BORD:CHAUFFEUR',
      'TERMINEE:SYSTEME',
    ]);
    expect(r['placesReservees'], 0);
    expect(r['placesOccupees'], r['passagersHorsApp'], reason: 'la place du client est libérée');

    await tester.toucher(find.byKey(const Key('bouton-retour-accueil')));
    await tester.attendre(find.byKey(const Key('champ-destination')));
  });

  testWidgets('demande sans réponse : expiration après 30 s (RM-04)', (tester) async {
    await demanderAuTaxiCommande(tester, taxiM: 4350);
    await tester.attendre(find.text(t.finReservationExpiree), limite: const Duration(seconds: 45));
    expect(find.text(t.attenteTitre), findsNothing);
    final r = await banc.reservation();
    expect(r['transitions'], ['DEMANDEE:CLIENT', 'EXPIREE:SYSTEME']);
    expect(r['placesReservees'], 0, reason: 'la place est rendue');
    expect(await etatsVusParLeTaxi(), contains('EXPIREE'), reason: 'le chauffeur est prévenu');
  });

  testWidgets('annulation par le client avant la montée', (tester) async {
    await demanderAuTaxiCommande(tester, taxiM: 4350);
    await accepter(tester);
    await tester.toucher(find.byKey(const Key('bouton-annuler')));
    await tester.toucher(find.byKey(const Key('confirmer-annulation')));
    await tester.attendre(find.text(t.finReservationAnnuleeClient));
    final r = await banc.reservation();
    expect(r['etat'], 'ANNULEE');
    expect(r['motif'], 'CLIENT');
    expect(r['placesReservees'], 0, reason: 'la place est rendue');
    expect(await etatsVusParLeTaxi(), contains('ANNULEE'), reason: 'le chauffeur est prévenu');
  });

  testWidgets('coupure réseau du client : la montée faite pendant la coupure est rattrapée', (
    tester,
  ) async {
    await demanderAuTaxiCommande(tester, taxiM: 4600);
    await accepter(tester);
    await banc.commander('couper-reseau');
    await banc.commander('taxi-avance', {'versM': 4700});
    await banc.attendreEtat(tester, 'EN_APPROCHE');
    await banc.commander('taxi-agit', {'action': 'prise-en-charge'});
    await banc.attendreEtat(tester, 'A_BORD');
    expect(find.text(t.suiviABord('901')), findsNothing, reason: 'réseau coupé');

    await banc.commander('retablir-reseau');
    await tester.attendre(find.text(t.suiviABord('901')));
    expect(find.byKey(const Key('prix-a-payer')), findsOneWidget);
  });

  testWidgets('taxi perdu : client averti, puis annulation par le système à 180 s', (tester) async {
    await demanderAuTaxiCommande(tester, taxiM: 4350);
    await accepter(tester);
    final chrono = Stopwatch()..start();
    await banc.commander('taxi-disparait');
    // L'app affiche ce message dès que la position n'est plus à jour (20 s, ENF-05).
    await tester.attendre(
      find.text(t.suiviPositionIndisponible),
      limite: const Duration(seconds: 60),
    );
    expect((await banc.reservation())['etat'], isNot('ANNULEE'), reason: 'averti avant');
    await tester.attendre(
      find.text(t.finReservationAnnuleeAutre),
      limite: const Duration(seconds: 200),
    );
    // La dernière position date de 5 s au plus avant la disparition.
    expect(chrono.elapsed, greaterThan(const Duration(seconds: 170)));
    final r = await banc.reservation();
    expect(r['etat'], 'ANNULEE');
    expect(r['motif'], 'SYSTEME');
    expect(r['placesReservees'], 0, reason: 'la place est rendue');
  });
}
