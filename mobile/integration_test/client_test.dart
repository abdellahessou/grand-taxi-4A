import 'package:flutter_map/flutter_map.dart';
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
  final boutonDemander = find.byKey(const Key('bouton-demander'));

  setUpAll(banc.verifier);

  /// Client à 4 700 m de la station Agdal, descente à l'arrêt Avenue Annakhil (531 m plus loin).
  /// [scenario] place le taxi et renvoie son numéro. S'arrête juste avant l'envoi de la demande.
  Future<void> choisirTaxi(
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
    // Lignes chargées, donc suggestions possibles. La position GPS, elle, peut arriver pendant
    // la saisie : le champ doit garder le focus (défaut n° 10).
    await tester.attendre(find.text('Agdal → Hay Riad'));
    await tester.enterText(destination, 'annakhil');
    await tester.toucher(find.text('Avenue Annakhil'));
    final voir = find.byKey(const Key('bouton-voir-taxis'));
    await tester.attendreQue(
      () async => tester.widget<FilledButton>(voir).onPressed != null,
      quoi: 'position GPS du client',
    );
    await tester.toucher(voir);
    await tester.toucher(find.byKey(Key('taxi-$numero')));
    await tester.attendre(boutonDemander);
  }

  Future<void> demander(
    WidgetTester tester, {
    required String scenario,
    required Map<String, Object?> params,
  }) async {
    await choisirTaxi(tester, scenario: scenario, params: params);
    await tester.toucher(boutonDemander);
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

  Future<void> annuler(WidgetTester tester) async {
    await tester.toucher(find.byKey(const Key('bouton-annuler')));
    await tester.toucher(find.byKey(const Key('confirmer-annulation')));
    await tester.attendre(find.text(t.finReservationAnnuleeClient));
  }

  /// Une seule réservation, une seule place décomptée, quel que soit le nombre d'envois.
  Future<void> verifierUneSeuleDemande({required int envois}) async {
    expect(await banc.commander('demandes'), {'recues': envois, 'creees': 1});
    final r = await banc.reservation();
    expect((r['etat'], r['nbPlaces'], r['placesReservees']), ('DEMANDEE', 1, 1));
  }

  /// Le suivi reste utilisable même si le fond de carte ne s'est pas chargé.
  void verifierCarte(String numero) {
    final carte = find.byType(FlutterMap);
    final trace = find.descendant(
      of: carte,
      matching: find.byWidgetPredicate(
        (w) => w is PolylineLayer && w.polylines.any((p) => p.points.length > 10),
      ),
    );
    expect(trace, findsOneWidget, reason: 'tracé de la ligne');
    expect(find.descendant(of: carte, matching: find.text(numero)), findsOneWidget);
    expect(find.byKey(const Key('bouton-annuler')).hitTestable(), findsOneWidget);
  }

  testWidgets('parcours complet, de la recherche à la note', (tester) async {
    // Taxi du simulateur, 350 m derrière le client : la course tient en 3 minutes à vitesse réelle.
    await demander(tester, scenario: 'course-client', params: {'clientM': 4700, 'distanceM': 350});
    var r = await banc.reservation();
    expect(r['nbPlaces'], 1);
    expect(r['placesReservees'], 1, reason: 'la place est réservée dès la demande');

    // Acceptation, puis approche : l'écran de suivi remplace l'attente.
    await tester.attendre(find.byKey(const Key('titre-suivi')));
    expect(find.text(t.attenteTitre), findsNothing);
    await tester.attendre(find.descendant(of: find.byType(FlutterMap), matching: find.text('100')));
    verifierCarte('100');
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

  testWidgets('descente demandée avec « Je descends ici » : l’écran de fin s’affiche (n° 17)', (
    tester,
  ) async {
    // Appui dès la montée, taxi encore près du point : la fin de course et la réponse de la
    // demande partent presque en même temps.
    await demander(tester, scenario: 'course-client', params: {'clientM': 4700, 'distanceM': 150});
    await tester.attendre(find.text(t.suiviABord('100')), limite: const Duration(seconds: 120));
    await tester.toucher(find.byKey(const Key('bouton-descendre')));
    await tester.attendre(find.text(t.finTitre), limite: const Duration(seconds: 40));
    // L'écran ne revient pas en arrière quand la réponse arrive après l'événement.
    await Future<void>.delayed(const Duration(seconds: 3));
    await tester.pump();
    expect(find.text(t.finTitre), findsOneWidget);
    final r = await banc.reservation();
    expect(r['etat'], 'TERMINEE');
    expect(r['placesOccupees'], r['passagersHorsApp'], reason: 'la place du client est libérée');
  });

  testWidgets('annulation avant l’acceptation : elle ne compte pas (RM-08)', (tester) async {
    await demanderAuTaxiCommande(tester, taxiM: 4350);
    await annuler(tester);
    final r = await banc.reservation();
    expect(r['motif'], 'CLIENT');
    expect(r['transitions'], ['DEMANDEE:CLIENT', 'ANNULEE:CLIENT']);
    expect(r['placesReservees'], 0, reason: 'la place est rendue');
    expect(await banc.commander('annulations'), {'comptees': 0, 'auSeuil': 0});
  });

  testWidgets('annulation après l’acceptation : elle compte une fois (RM-08, EF-34)', (
    tester,
  ) async {
    await demanderAuTaxiCommande(tester, taxiM: 4350);
    await accepter(tester);
    await annuler(tester);
    final r = await banc.reservation();
    expect(r['etat'], 'ANNULEE');
    expect(r['motif'], 'CLIENT');
    expect(r['transitions'], contains('ACCEPTEE:CHAUFFEUR'));
    // Comptée, mais encore sous le seuil de 3 en 30 jours de la liste du back-office.
    expect(await banc.commander('annulations'), {'comptees': 1, 'auSeuil': 0});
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

  // Après les cas courts : /auth accepte 5 connexions par minute, et chaque cas se connecte.
  testWidgets('demande sans réponse : expiration après 30 s (RM-04)', (tester) async {
    await demanderAuTaxiCommande(tester, taxiM: 4350);
    await tester.attendre(find.text(t.finReservationExpiree), limite: const Duration(seconds: 45));
    expect(find.text(t.attenteTitre), findsNothing);
    final r = await banc.reservation();
    expect(r['transitions'], ['DEMANDEE:CLIENT', 'EXPIREE:SYSTEME']);
    expect(r['placesReservees'], 0, reason: 'la place est rendue');
    expect(await etatsVusParLeTaxi(), contains('EXPIREE'), reason: 'le chauffeur est prévenu');
  });

  group('réseau coupé pendant l’envoi de la demande', () {
    const taxi = {'clientM': 4700, 'taxiM': 4350};
    // Le texte dépend du moment de la coupure (connexion refusée, fermée ou trop lente).
    final messageErreur = find.byType(SnackBar);

    testWidgets('réponse perdue : au retour du réseau, l’app retrouve sa demande', (tester) async {
      await choisirTaxi(tester, scenario: 'taxi', params: taxi);
      await banc.commander('perdre-reponse', {'requete': 'POST /reservations'});
      await tester.toucher(boutonDemander);
      await tester.attendre(messageErreur);
      await verifierUneSeuleDemande(envois: 1);

      await banc.commander('retablir-reseau');
      await tester.attendre(find.text(t.attenteTitre));
      await verifierUneSeuleDemande(envois: 1);
    });

    testWidgets('réponse perdue, nouvel appui : la même demande est rejouée', (tester) async {
      await choisirTaxi(tester, scenario: 'taxi', params: taxi);
      await banc.commander('perdre-reponse', {'requete': 'POST /reservations'});
      await tester.toucher(boutonDemander);
      await tester.attendre(messageErreur);
      await verifierUneSeuleDemande(envois: 1);

      await banc.commander('retablir-reseau');
      await tester.toucher(boutonDemander);
      await tester.attendre(find.text(t.attenteTitre));
      await verifierUneSeuleDemande(envois: 2);
    });

    testWidgets('demande jamais partie, nouvel appui : une seule réservation', (tester) async {
      await choisirTaxi(tester, scenario: 'taxi', params: taxi);
      await banc.commander('couper-reseau');
      await tester.toucher(boutonDemander);
      await tester.attendre(messageErreur);
      expect(await banc.commander('demandes'), {'recues': 0, 'creees': 0});

      await banc.commander('retablir-reseau');
      await tester.toucher(boutonDemander);
      await tester.attendre(find.text(t.attenteTitre));
      await verifierUneSeuleDemande(envois: 1);
    });
  });

  testWidgets('taxi retrouvé après 60 s : les deux avertissements disparaissent', (tester) async {
    await demanderAuTaxiCommande(tester, taxiM: 4350);
    await accepter(tester);
    await banc.commander('taxi-disparait');
    await tester.attendre(find.text(t.suiviSansNouvelles), limite: const Duration(seconds: 90));
    expect(find.text(t.suiviPositionIndisponible), findsOneWidget);
    await banc.commander('taxi-revient');
    await tester.attendreAbsence(find.text(t.suiviSansNouvelles));
    expect(find.text(t.suiviPositionIndisponible), findsNothing);
    // À 350 m du client, le taxi est « en approche » (500 m) : la course continue.
    await banc.attendreEtat(tester, 'EN_APPROCHE');
  });

  testWidgets(
    'taxi perdu : les avertissements restent après une reconnexion et une réouverture (n° 12)',
    (tester) async {
      await demanderAuTaxiCommande(tester, taxiM: 4350);
      await accepter(tester);
      final marqueurTaxi = find.byKey(const Key('marqueur-taxi'));
      await tester.attendre(marqueurTaxi);
      await banc.commander('taxi-disparait');
      await tester.attendre(find.text(t.suiviSansNouvelles), limite: const Duration(seconds: 90));

      // À la reconnexion, le serveur renvoie l'ancienne position : elle ne doit rien effacer.
      await banc.commander('couper-reseau');
      await banc.attendreTempsReel(tester, connecte: false);
      await banc.commander('retablir-reseau');
      await banc.attendreTempsReel(tester, connecte: true);
      final fin = DateTime.now().add(const Duration(seconds: 3));
      while (DateTime.now().isBefore(fin)) {
        await tester.pump(const Duration(milliseconds: 200));
        expect(find.text(t.suiviPositionIndisponible), findsOneWidget);
        expect(find.text(t.suiviSansNouvelles), findsOneWidget);
      }

      // App fermée puis rouverte : la surveillance n'émet plus rien, le serveur doit le redire.
      await banc.ouvrirApp(tester);
      expect(find.text(t.suiviSansNouvelles), findsNothing, reason: 'app neuve');
      await tester.attendre(find.text(t.suiviSansNouvelles));
      expect(find.text(t.suiviPositionIndisponible), findsOneWidget);
      await tester.attendre(marqueurTaxi);

      await banc.commander('taxi-revient');
      await tester.attendreAbsence(find.text(t.suiviSansNouvelles));
      expect(find.text(t.suiviPositionIndisponible), findsNothing);
      await banc.attendreEtat(tester, 'EN_APPROCHE');
    },
  );

  testWidgets(
    'taxi perdu : client averti à 20 s et à 60 s, puis annulation par le système à 180 s',
    (tester) async {
      await demanderAuTaxiCommande(tester, taxiM: 4350);
      await accepter(tester);
      final chrono = Stopwatch()..start();
      await banc.commander('taxi-disparait');
      // La dernière position date de 5 s au plus avant la disparition : chaque seuil peut donc
      // arriver jusqu'à 5 s plus tôt sur ce chronomètre.
      await tester.attendre(
        find.text(t.suiviPositionIndisponible),
        limite: const Duration(seconds: 40),
      );
      expect(chrono.elapsed, greaterThan(const Duration(seconds: 14)), reason: 'ENF-05 : 20 s');
      expect(find.text(t.suiviSansNouvelles), findsNothing, reason: 'pas avant 60 s');
      await tester.attendre(find.text(t.suiviSansNouvelles), limite: const Duration(seconds: 60));
      expect(chrono.elapsed, greaterThan(const Duration(seconds: 54)), reason: 'RM-18 : 60 s');
      expect((await banc.reservation())['etat'], isNot('ANNULEE'), reason: 'averti avant');
      await tester.attendre(
        find.text(t.finReservationAnnuleeAutre),
        limite: const Duration(seconds: 200),
      );
      expect(chrono.elapsed, greaterThan(const Duration(seconds: 170)));
      final r = await banc.reservation();
      expect(r['etat'], 'ANNULEE');
      expect(r['motif'], 'SYSTEME');
      expect(r['placesReservees'], 0, reason: 'la place est rendue');
    },
  );
}
