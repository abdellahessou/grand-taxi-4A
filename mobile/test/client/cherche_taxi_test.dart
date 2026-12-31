import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/client/attente_taxi.dart';
import 'package:grand_taxi/client/parcours_recherche.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_client.dart';
import '../support/doublures.dart';
import '../notifications/enregistrement_push_test.dart' show PushSimule;

/// EF-86 et EF-89 : « Je cherche un taxi », puis la réponse à une proposition, contre une API et
/// un socket simulés.
void main() {
  late AppClientSimulee app;
  Map<String, Object?>? reservation;
  Map<String, Object?>? proposition;
  late ReponseSimulee Function(RequestOptions r) attendre;
  late ReponseSimulee Function(RequestOptions r) accepter;
  late DateTime heure;
  var coupe = false;

  Map<String, Object?> propositionApi({
    String id = 'p-1',
    String etat = 'EN_ATTENTE',
    int nb = 2,
    int expireDansS = 30,
    int? etaS = 162,
  }) => {
    'id': id,
    'etat': etat,
    'nbPlaces': nb,
    'expireDansS': expireDansS,
    'dureeS': 30,
    'numeroTaxi': '142',
    'ligneNom': 'Agdal → Hay Riad',
    'noteChauffeur': 4.6,
    'tarifPlaceDh': 7,
    'tarifNuit': false,
    'montantDh': 7 * nb,
    'pointMontee': {'lat': 33.9716, 'lon': -6.85},
    'marcheDepartM': 40,
    'arretDescente': 'Hay Riad',
    'etaS': etaS,
    'reservationId': null,
  };

  ReponseSimulee refus(String message, [int statut = 409]) =>
      ReponseSimulee(statut, {'statusCode': statut, 'message': message});

  ReponseSimulee serveur(RequestOptions r) {
    if (coupe) coupureReseau(r);
    return switch ((r.method, r.path)) {
      ('GET', '/lignes') => const ReponseSimulee(200, [ligneApi]),
      ('GET', '/lignes/l-1') => const ReponseSimulee(200, ligneApi),
      ('GET', '/parametres/publics') => const ReponseSimulee(200, {
        'corridor_m': 300,
        'position_mouvement_s': 5,
        'position_arret_s': 15,
      }),
      ('GET', '/reservations/courante') =>
        reservation == null ? const ReponseSimulee(404) : ReponseSimulee(200, reservation),
      ('GET', '/taxis/disponibles') => const ReponseSimulee(200, <Object?>[]),
      ('PUT', '/attente') => attendre(r),
      ('DELETE', '/attente') => const ReponseSimulee(204),
      ('GET', '/propositions/courante') =>
        proposition == null ? const ReponseSimulee(404) : ReponseSimulee(200, proposition),
      ('POST', '/propositions/p-1/accepter') => accepter(r),
      ('POST', '/propositions/p-1/refuser') => ReponseSimulee(200, propositionApi(etat: 'REFUSEE')),
      _ => const ReponseSimulee(404),
    };
  }

  setUp(() {
    reservation = null;
    proposition = null;
    coupe = false;
    attendre = (_) => const ReponseSimulee(200, {'dureeS': 60});
    accepter = (_) => ReponseSimulee(200, reservation = reservationApi(etat: 'ACCEPTEE'));
    heure = DateTime.utc(2026, 12, 13, 10);
    AttenteTaxiNotifier.maintenant = () => heure;
    addTearDown(() => AttenteTaxiNotifier.maintenant = DateTime.now);
    app = AppClientSimulee(serveur);
  });

  Finder cle(String c) => find.byKey(Key(c));
  int envois(String methode, String chemin) =>
      app.api.requetes.where((r) => r.method == methode && r.path == chemin).length;
  int puts() => envois('PUT', '/attente');

  Future<void> choisirDestination(WidgetTester tester) async {
    await app.demarrer(tester);
    app.container
        .read(parcoursRechercheProvider.notifier)
        .choisirDestination(const Lieu(LatLng(33.955, -6.85), 'Hay Riad'));
    await tester.pumpAndSettle();
  }

  /// Écran de recherche → feuille → client visible, pour 2 places.
  Future<void> activer(WidgetTester tester) async {
    await choisirDestination(tester);
    await tester.tap(cle('bouton-cherche'));
    await tester.pumpAndSettle();
    await tester.tap(cle('cherche-plus'));
    await tester.pumpAndSettle();
    await tester.tap(cle('cherche-activer'));
    await tester.pumpAndSettle();
  }

  Future<void> pousser(WidgetTester tester, Map<String, Object?> p) async {
    app.prise.pousser('proposition', p);
    await tester.pumpAndSettle();
  }

  testWidgets('le texte clair vient avant l’activation : rien n’est envoyé avant l’accord', (
    tester,
  ) async {
    await app.demarrer(tester);
    // Sans destination, le bouton est inactif.
    expect(tester.widget<OutlinedButton>(cle('bouton-cherche')).onPressed, isNull);
    app.container
        .read(parcoursRechercheProvider.notifier)
        .choisirDestination(const Lieu(LatLng(33.955, -6.85), 'Hay Riad'));
    await tester.pumpAndSettle();
    await tester.tap(cle('bouton-cherche'));
    await tester.pumpAndSettle();
    final texte = tester.widget<Text>(cle('cherche-explication')).data!;
    expect(texte, contains('ni votre nom, ni votre numéro, ni votre position exacte'));
    expect(texte, contains('vous pouvez arrêter'));
    expect(puts(), 0);

    await tester.tap(cle('cherche-plus'));
    await tester.pumpAndSettle();
    await tester.tap(cle('cherche-activer'));
    await tester.pumpAndSettle();
    expect(find.text('Vous êtes visible des chauffeurs'), findsOneWidget);
    expect(find.text('2 places vers Hay Riad'), findsOneWidget);
    expect(cle('feuille-cherche'), findsNothing);
    final envoi = app.api.requetes.firstWhere((r) => r.path == '/attente');
    expect(envoi.data, {
      'position': {'lon': -6.8498, 'lat': 33.9716},
      'destination': {'lon': -6.85, 'lat': 33.955},
      'nbPlaces': 2,
    });
  });

  testWidgets('refus à l’activation : la raison reste dans la feuille', (tester) async {
    attendre = (_) => refus('Aucune ligne ne relie votre position à cette destination');
    await activer(tester);
    expect(find.text('Aucune ligne ne relie votre position à cette destination'), findsOneWidget);
    expect(cle('feuille-cherche'), findsOneWidget);
  });

  testWidgets('renouvelée toutes les 20 s, seulement quand l’app est devant', (tester) async {
    await activer(tester);
    final debut = puts();
    await tester.pump(const Duration(seconds: 20));
    await tester.pumpAndSettle();
    expect(puts(), debut + 1);

    for (final e in const [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(e);
    }
    await tester.pump(const Duration(minutes: 3));
    expect(puts(), debut + 1);
    for (final e in const [
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(e);
    }
    await tester.pumpAndSettle();
    expect(puts(), debut + 2);
  });

  testWidgets('arrêt : l’API est prévenue et plus rien n’est renouvelé', (tester) async {
    await activer(tester);
    await tester.tap(cle('cherche-arreter'));
    await tester.pumpAndSettle();
    expect(find.text('Où allez-vous ?'), findsOneWidget);
    expect(envois('DELETE', '/attente'), 1);
    final apres = puts();
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(puts(), apres);
  });

  testWidgets('sans réseau : le client le sait, puis l’attente reprend seule', (tester) async {
    await activer(tester);
    coupe = true;
    await tester.pump(const Duration(seconds: 20));
    await tester.pumpAndSettle();
    expect(find.text('Connexion perdue'), findsOneWidget);
    coupe = false;
    await tester.pump(const Duration(seconds: 20));
    await tester.pumpAndSettle();
    expect(find.text('Vous êtes visible des chauffeurs'), findsOneWidget);
  });

  testWidgets('proposition : taxi, prix, délai ; ni chauffeur ni immatriculation', (tester) async {
    await activer(tester);
    await pousser(tester, propositionApi());
    expect(find.text('Le taxi n° 142 vous propose 2 places'), findsOneWidget);
    expect(find.text('Agdal → Hay Riad · note 4,6'), findsOneWidget);
    expect(find.text('14 DH à payer à bord (7 DH par place)'), findsOneWidget);
    expect(find.text('Point de montée à 40 m de vous'), findsOneWidget);
    expect(find.text('Descente vers Hay Riad'), findsOneWidget);
    // 162 s : minute supérieure, comme dans la liste des taxis.
    expect(find.text('Il arrive dans environ 3 min'), findsOneWidget);
    expect(tester.widget<Text>(cle('compte-a-rebours')).data, contains('30'));
    // Une relecture ne rallonge pas le délai affiché.
    heure = heure.add(const Duration(seconds: 12));
    await pousser(tester, propositionApi(expireDansS: 30));
    await tester.pump(const Duration(milliseconds: 250));
    expect(tester.widget<Text>(cle('compte-a-rebours')).data, contains('18'));
    // L'attente continue d'être renouvelée pendant la réponse.
    proposition = propositionApi(expireDansS: 10);
    final avant = puts();
    await tester.pump(const Duration(seconds: 20));
    await tester.pumpAndSettle();
    expect(puts(), avant + 1);
  });

  testWidgets('temps d’arrivée inconnu du serveur : la ligne n’est pas affichée', (tester) async {
    await activer(tester);
    await pousser(tester, propositionApi(etaS: null));
    expect(cle('proposition-titre'), findsOneWidget);
    expect(cle('proposition-arrivee'), findsNothing);
    expect(cle('proposition-oui'), findsOneWidget);
  });

  testWidgets('Oui : la réservation déjà acceptée ouvre le suivi', (tester) async {
    await activer(tester);
    await pousser(tester, propositionApi());
    await tester.tap(cle('proposition-oui'));
    await tester.pumpAndSettle();
    expect(envois('POST', '/propositions/p-1/accepter'), 1);
    expect(cle('proposition-titre'), findsNothing);
    expect(find.textContaining('12345-A-1'), findsOneWidget);
    // Plus aucun renouvellement une fois la réservation prise.
    final apres = puts();
    await tester.pump(const Duration(minutes: 1));
    expect(puts(), apres);
  });

  testWidgets('Non : retour à l’attente, sans message', (tester) async {
    await activer(tester);
    await pousser(tester, propositionApi());
    await tester.tap(cle('proposition-non'));
    await tester.pumpAndSettle();
    expect(find.text('Vous êtes visible des chauffeurs'), findsOneWidget);
    expect(cle('cherche-message'), findsNothing);
    // Un événement en retard ne rouvre pas la proposition.
    await pousser(tester, propositionApi());
    expect(cle('proposition-titre'), findsNothing);
  });

  testWidgets('taxi déjà passé au moment du Oui : message clair, et l’attente continue', (
    tester,
  ) async {
    const message = 'Ce taxi a déjà dépassé votre point de montée. Restez visible';
    accepter = (_) {
      // L'événement de fermeture arrive avant la réponse HTTP : c'est elle qui explique.
      app.prise.pousser('proposition', propositionApi(etat: 'ANNULEE'));
      return refus(message);
    };
    await activer(tester);
    await pousser(tester, propositionApi());
    await tester.tap(cle('proposition-oui'));
    await tester.pumpAndSettle();
    expect(find.text(message), findsOneWidget);
    expect(find.text('Vous êtes visible des chauffeurs'), findsOneWidget);
    final avant = puts();
    await tester.pump(const Duration(seconds: 20));
    await tester.pumpAndSettle();
    expect(puts(), avant + 1);
  });

  testWidgets('expirée ou retirée : le client reste visible et sait pourquoi', (tester) async {
    await activer(tester);
    await pousser(tester, propositionApi());
    await pousser(tester, propositionApi(etat: 'EXPIREE', expireDansS: 0));
    expect(find.text('La proposition du taxi n° 142 a expiré.'), findsOneWidget);
    await pousser(tester, propositionApi(id: 'p-2'));
    expect(cle('proposition-titre'), findsOneWidget);
    await pousser(tester, propositionApi(id: 'p-2', etat: 'ANNULEE'));
    expect(find.text('La proposition du taxi n° 142 n\'est plus valable.'), findsOneWidget);
  });

  testWidgets('app rouverte : la proposition est relue ; après le Non, retour à la recherche', (
    tester,
  ) async {
    proposition = propositionApi(expireDansS: 12);
    await app.demarrer(tester);
    expect(cle('proposition-titre'), findsOneWidget);
    expect(tester.widget<Text>(cle('compte-a-rebours')).data, contains('12'));
    proposition = null;
    await tester.tap(cle('proposition-non'));
    await tester.pumpAndSettle();
    expect(find.text('Où allez-vous ?'), findsOneWidget);
    // L'attente n'a pas été rallumée sans son accord.
    expect(puts(), 0);
  });

  testWidgets('coupure pendant la réponse : le Oui se renvoie, l’API le rejoue', (tester) async {
    await activer(tester);
    await pousser(tester, propositionApi());
    coupe = true;
    await tester.tap(cle('proposition-oui'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Serveur injoignable'), findsOneWidget);
    coupe = false;
    await tester.tap(cle('proposition-oui'));
    await tester.pumpAndSettle();
    expect(find.textContaining('12345-A-1'), findsOneWidget);
  });

  testWidgets('Oui passé mais réponse perdue : l’événement ouvre le suivi', (tester) async {
    await activer(tester);
    await pousser(tester, propositionApi());
    reservation = reservationApi(etat: 'ACCEPTEE');
    await pousser(tester, propositionApi(etat: 'ACCEPTEE'));
    expect(find.textContaining('12345-A-1'), findsOneWidget);
  });

  testWidgets('événement perdu pendant une coupure : la reconnexion relit la proposition', (
    tester,
  ) async {
    await activer(tester);
    app.prise.emettre('disconnect', 'transport close');
    proposition = propositionApi(expireDansS: 20);
    app.prise.emettre('connect');
    await tester.pumpAndSettle();
    expect(cle('proposition-titre'), findsOneWidget);
    // Fermée pendant une seconde coupure, délai passé.
    heure = heure.add(const Duration(seconds: 25));
    app.prise.emettre('disconnect', 'transport close');
    proposition = null;
    app.prise.emettre('connect');
    await tester.pumpAndSettle();
    expect(find.text('La proposition du taxi n° 142 a expiré.'), findsOneWidget);
  });

  testWidgets('notification touchée : la proposition est relue', (tester) async {
    final push = PushSimule();
    app.push = push;
    await app.demarrer(tester);
    proposition = propositionApi(expireDansS: 20);
    push.touchees.add({'propositionId': 'p-1', 'numeroTaxi': '142'});
    await tester.pumpAndSettle();
    expect(cle('proposition-titre'), findsOneWidget);
  });

  testWidgets('compte suspendu pendant l’attente : elle s’arrête avec la raison', (tester) async {
    await activer(tester);
    attendre = (_) => refus('Compte suspendu', 403);
    await tester.pump(const Duration(seconds: 20));
    await tester.pumpAndSettle();
    expect(find.text('Où allez-vous ?'), findsOneWidget);
    expect(find.text('Compte suspendu'), findsOneWidget);
  });

  testWidgets('petit téléphone et grand texte : Oui et Non restent visibles', (tester) async {
    tester.view.physicalSize = const Size(360 * 2, 640 * 2);
    tester.view.devicePixelRatio = 2;
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    proposition = propositionApi();
    await app.demarrer(tester);
    for (final c in ['proposition-oui', 'proposition-non']) {
      expect(tester.getRect(cle(c)).bottom, lessThanOrEqualTo(640), reason: c);
    }
    expect(tester.takeException(), isNull);
  });
}
