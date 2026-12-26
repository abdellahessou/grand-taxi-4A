import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/chauffeur/widgets_chauffeur.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/l10n/app_localizations_fr.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/banc.dart';

/// App chauffeur sur l'émulateur. À lancer avec « npm run test:e2e -- --app chauffeur »
/// (backend/). Le pilote déplace le GPS de l'émulateur et joue le client par l'API.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final banc = Banc(Saveur.chauffeur);
  final t = AppLocalizationsFr();
  const clientM = 4700;

  Finder cle(String k) => find.byKey(Key(k));

  /// Compteur de l'écran « en route », revenu à 6.
  final sixPlacesLibres = find.byWidgetPredicate(
    (w) => w is Text && w.key == const Key('places-libres') && w.data == '6',
  );

  setUpAll(banc.verifier);

  /// Taxi à [taxiM] sur Agdal → Hay Riad, vide, service ouvert par les vrais écrans.
  Future<void> ouvrirService(WidgetTester tester, {required int taxiM}) async {
    await banc.connecter(tester, scenario: () => banc.commander('gps', {'m': taxiM}));
    await tester.toucher(find.text('Agdal → Hay Riad'));
    final demarrer = cle('bouton-demarrer');
    await tester.attendreQue(
      () async => tester.widget<GrosBouton>(demarrer).surAppui != null,
      quoi: 'véhicule chargé',
    );
    await tester.toucher(demarrer);
    await tester.attendre(cle('bouton-fin-service'));
  }

  /// Le client simulé réserve à [clientM] ; le chauffeur voit la demande.
  Future<void> recevoirDemande(WidgetTester tester, {int versM = 5231, int nbPlaces = 1}) async {
    await tester.pendant(
      banc.commander('client-reserve', {'depuisM': clientM, 'versM': versM, 'nbPlaces': nbPlaces}),
    );
    await tester.attendre(cle('bouton-accepter'));
  }

  Future<void> accepter(WidgetTester tester) async {
    await tester.toucher(cle('bouton-accepter'));
    await tester.attendre(cle('bouton-a-bord'));
  }

  Future<void> rouler(WidgetTester tester, int deM, int versM) =>
      tester.pendant(banc.commander('rouler', {'deM': deM, 'versM': versM}));

  Future<List<Object?>> etatsVusParLeClient() async =>
      (await banc.commander('client-etats'))['etats'] as List<Object?>;

  /// Fin du service par l'appui long, puis retour à l'écran de départ.
  Future<void> fermerService(WidgetTester tester) async {
    await tester.attendre(cle('bouton-fin-service'));
    await tester.ensureVisible(cle('bouton-fin-service'));
    await tester.longPress(cle('bouton-fin-service'));
    await tester.attendre(cle('bouton-demarrer'));
    expect((await banc.commander('service'))['ferme'], isTrue);
  }

  testWidgets('parcours complet, du début à la fin du service', (tester) async {
    await ouvrirService(tester, taxiM: 4350);
    await recevoirDemande(tester, nbPlaces: 2);
    expect(find.text(t.chDemandePlaces(2)), findsOneWidget);
    await accepter(tester);

    await rouler(tester, 4350, clientM);
    await banc.attendreEtat(tester, 'EN_APPROCHE');
    await tester.toucher(cle('bouton-a-bord'));
    await tester.attendre(cle('bouton-depose'));
    var r = await banc.attendreEtat(tester, 'A_BORD');
    expect((r['placesOccupees'], r['placesReservees']), (2, 0));

    // RM-06 : la dépose est détectée à l'arrêt, le chauffeur n'appuie sur rien.
    await rouler(tester, clientM, 5231);
    r = await banc.attendreEtat(tester, 'TERMINEE');
    expect(r['transitions'], [
      'DEMANDEE:CLIENT',
      'ACCEPTEE:CHAUFFEUR',
      'EN_APPROCHE:SYSTEME',
      'A_BORD:CHAUFFEUR',
      'TERMINEE:SYSTEME',
    ]);
    expect((r['placesOccupees'], r['placesReservees']), (0, 0));
    await tester.attendre(sixPlacesLibres);
    expect(await etatsVusParLeClient(), contains('TERMINEE'));
    await fermerService(tester);
  });

  testWidgets('demande sans réponse : elle disparaît de l’écran du chauffeur', (tester) async {
    await ouvrirService(tester, taxiM: 4350);
    await recevoirDemande(tester);
    await tester.attendreAbsence(cle('bouton-accepter'), limite: const Duration(seconds: 45));
    final r = await banc.attendreEtat(tester, 'EXPIREE');
    expect(r['placesReservees'], 0);
    await fermerService(tester);
  });

  testWidgets('annulation par le client : la place revient à l’écran du chauffeur', (tester) async {
    await ouvrirService(tester, taxiM: 4350);
    await recevoirDemande(tester);
    await accepter(tester);
    await banc.commander('client-annule');
    await tester.attendreAbsence(cle('bouton-a-bord'));
    await tester.attendre(sixPlacesLibres);
    final r = await banc.reservation();
    expect((r['etat'], r['motif'], r['placesReservees']), ('ANNULEE', 'CLIENT', 0));
    await fermerService(tester);
  });

  testWidgets('client absent : bouton ABSENT après 2 min d’attente (RM-07)', (tester) async {
    await ouvrirService(tester, taxiM: 4600);
    await recevoirDemande(tester);
    await accepter(tester);
    await rouler(tester, 4600, clientM);
    await tester.attendre(find.text(t.chAbsentPossible), limite: const Duration(seconds: 150));
    await tester.toucher(cle('bouton-absent'));
    final r = await banc.attendreEtat(tester, 'NON_PRESENTE');
    expect(r['placesReservees'], 0);
    expect(await etatsVusParLeClient(), contains('NON_PRESENTE'), reason: 'le client est prévenu');

    // Historique : « Client absent », pas le code de l'API.
    await fermerService(tester);
    await tester.toucher(cle('bouton-profil'));
    await tester.toucher(cle('bouton-historique'));
    await tester.toucher(
      find.byWidgetPredicate((w) {
        final k = w.key;
        return k is ValueKey<String> && k.value.startsWith('service-');
      }),
    );
    await tester.attendre(find.text(t.etatNonPresentee));
  });

  testWidgets('coupure réseau du chauffeur : DÉPOSÉ part à la reconnexion', (tester) async {
    await ouvrirService(tester, taxiM: 4650);
    await recevoirDemande(tester, versM: 4900);
    await accepter(tester);
    await rouler(tester, 4650, clientM);
    await banc.attendreEtat(tester, 'EN_APPROCHE');
    await tester.toucher(cle('bouton-a-bord'));
    await tester.attendre(cle('bouton-depose'));

    // 120 m avant l'arrêt : la dépose automatique (100 m) ne s'est pas encore déclenchée.
    await rouler(tester, clientM, 4780);
    await banc.commander('couper-reseau');
    await tester.toucher(cle('bouton-depose'));
    await tester.attendre(cle('deposes-en-attente'));
    expect((await banc.reservation())['etat'], 'A_BORD', reason: 'réseau coupé');

    await banc.commander('retablir-reseau');
    final r = await banc.attendreEtat(tester, 'TERMINEE');
    expect((r['transitions'] as List<Object?>).last, 'TERMINEE:CHAUFFEUR');
    expect((r['placesOccupees'], r['placesReservees']), (0, 0));
    await tester.attendreAbsence(cle('deposes-en-attente'));
    await fermerService(tester);
  });
}
