import 'dart:async';

import 'dart:math' as math;

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/carte/distance.dart';
import 'package:grand_taxi/carte/marqueurs_ecartes.dart';
import 'package:grand_taxi/client/fiche_taxi.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_client.dart';
import '../support/doublures.dart';

/// EF-84 : taxis sur la carte de recherche et fiche d'un taxi. Ligne de test : 5 000 m du nord au
/// sud ; le client est vers 3 155 m, donc « Hay Riad » (terminus) est son seul arrêt suivant.
void main() {
  late AppClientSimulee app;
  late List<Map<String, Object?>> taxis;
  late ReponseSimulee Function(RequestOptions r) lister;
  late ReponseSimulee Function(RequestOptions r) reserver;
  late ReponseSimulee Function(RequestOptions r) rechercher;
  Map<String, Object?>? courante;

  Map<String, Object?> taxi({
    String id = 's-1',
    String numero = '142',
    int places = 3,
    double abscisseM = 1000,
    double lat = 33.991,
    bool station = false,
    bool nonAJour = false,
  }) => {
    'serviceId': id,
    'numeroTaxi': numero,
    'ligne': {'id': 'l-1', 'nom': 'Agdal → Hay Riad'},
    'placesLibres': places,
    'note': 4.6,
    'position': {'lat': lat, 'lon': -6.85},
    'abscisseM': abscisseM,
    'aLaStation': station,
    'nonAJour': nonAJour,
  };

  /// Ligne de test avec un arrêt de plus entre le client et le terminus.
  final ligneTroisArrets = {
    ...ligneApi,
    'arrets': [
      (ligneApi['arrets']! as List).first,
      {...((ligneApi['arrets']! as List).last as Map), 'ordre': 3},
      {
        'id': 'a-3',
        'nom': 'Avenue Annakhil',
        'ordre': 2,
        'abscisseM': 4000,
        'position': {
          'type': 'Point',
          'coordinates': [-6.85, 33.964],
        },
      },
    ],
  };

  ReponseSimulee serveur(RequestOptions r) => switch ((r.method, r.path)) {
    ('GET', '/lignes') => const ReponseSimulee(200, [ligneApi]),
    ('GET', '/lignes/l-1') => ReponseSimulee(200, ligneTroisArrets),
    ('GET', '/parametres/publics') => const ReponseSimulee(200, {
      'corridor_m': 300,
      'station_rayon_m': 150,
      'position_mouvement_s': 5,
      'position_arret_s': 15,
    }),
    ('GET', '/reservations/courante') =>
      courante == null ? const ReponseSimulee(404) : ReponseSimulee(200, courante),
    ('GET', '/taxis/disponibles') => lister(r),
    ('POST', '/recherches') => rechercher(r),
    ('POST', '/reservations') => reserver(r),
    ('GET', '/reservations') => const ReponseSimulee(200, <Object?>[]),
    _ => const ReponseSimulee(404),
  };

  setUp(() {
    courante = null;
    taxis = [taxi()];
    lister = (_) => ReponseSimulee(200, taxis);
    rechercher = (_) => const ReponseSimulee(500);
    reserver = (_) => ReponseSimulee(201, courante = reservationApi());
    app = AppClientSimulee(serveur);
  });

  int appels() => app.api.nombre('/taxis/disponibles');
  Finder marqueur(String numero) => find.byKey(Key('carte-taxi-$numero'));
  Finder cle(String c) => find.byKey(Key(c));
  bool demandable(WidgetTester tester) =>
      tester.widget<FilledButton>(cle('fiche-demander')).onPressed != null;
  bool actif(WidgetTester tester, String c) => tester.widget<IconButton>(cle(c)).onPressed != null;
  String? raison(WidgetTester tester) =>
      cle('fiche-raison').evaluate().isEmpty ? null : tester.widget<Text>(cle('fiche-raison')).data;

  Future<void> ouvrir(WidgetTester tester, [String numero = '142']) async {
    await tester.tap(marqueur(numero));
    await tester.pumpAndSettle();
    expect(cle('fiche-taxi'), findsOneWidget);
  }

  testWidgets('marqueur : places libres, zone de 48 px, étiquette pour un lecteur d’écran', (
    tester,
  ) async {
    await app.demarrer(tester);
    expect(marqueur('142'), findsOneWidget);
    expect(find.descendant(of: marqueur('142'), matching: find.text('3')), findsOneWidget);
    expect(tester.getSize(marqueur('142')), const Size(48, 48));
    expect(find.bySemanticsLabel('Taxi n° 142, Agdal → Hay Riad, 3 places libres'), findsOneWidget);
  });

  testWidgets('relue toutes les 5 s, seulement quand l’écran est visible', (tester) async {
    await app.demarrer(tester);
    final debut = appels();
    expect(debut, greaterThanOrEqualTo(1));
    taxis = [taxi(places: 2)];
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(appels(), debut + 1);
    expect(find.descendant(of: marqueur('142'), matching: find.text('2')), findsOneWidget);

    // Un autre écran par-dessus : plus aucun appel.
    await tester.tap(cle('bouton-historique'));
    await tester.pumpAndSettle();
    final cache = appels();
    await tester.pump(const Duration(seconds: 30));
    expect(appels(), cache);

    // Retour : relecture immédiate.
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(appels(), greaterThan(cache));

    // App en arrière-plan, puis de retour.
    for (final e in const [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(e);
    }
    final pause = appels();
    await tester.pump(const Duration(seconds: 30));
    expect(appels(), pause);
    for (final e in const [
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(e);
    }
    await tester.pumpAndSettle();
    expect(appels(), greaterThan(pause));
  });

  testWidgets('trois échecs de suite vident la carte ; un seul ne change rien', (tester) async {
    await app.demarrer(tester);
    lister = (_) => const ReponseSimulee(500);
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(marqueur('142'), findsOneWidget);
    for (var i = 0; i < 2; i++) {
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    }
    expect(marqueur('142'), findsNothing);
  });

  testWidgets('fiche : infos, terminus par défaut, autre arrêt au choix, puis demande', (
    tester,
  ) async {
    await app.demarrer(tester);
    await ouvrir(tester);
    expect(find.text('Taxi n° 142'), findsOneWidget);
    expect(find.text('Agdal → Hay Riad · note 4,6'), findsOneWidget);
    expect(find.text('3 places libres'), findsOneWidget);
    expect(find.text('Descente : Hay Riad'), findsOneWidget);
    expect(raison(tester), isNull);

    // Station Agdal est derrière le client : elle n'est pas proposée.
    await tester.ensureVisible(cle('fiche-descente'));
    await tester.tap(cle('fiche-descente'));
    await tester.pumpAndSettle();
    expect(find.text('Descente : Station Agdal'), findsNothing);
    await tester.tap(find.text('Descente : Avenue Annakhil').last);
    await tester.pumpAndSettle();
    await tester.tap(cle('fiche-plus'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(cle('fiche-demander'));
    await tester.tap(cle('fiche-demander'));
    await tester.pumpAndSettle();

    final envoi = app.api.requetes.lastWhere((r) => r.path == '/reservations').data as Map;
    expect(envoi, {
      'serviceId': 's-1',
      'nbPlaces': 2,
      'priseEnCharge': {'lon': -6.8498, 'lat': 33.9716},
      'depose': {'lon': -6.85, 'lat': 33.964},
      'cleIdempotence': isA<String>(),
    });
    expect(find.text('Demande envoyée'), findsOneWidget);
  });

  testWidgets('bouton bloqué avec la raison, qui suit la situation', (tester) async {
    await app.demarrer(tester);
    await ouvrir(tester);
    expect(demandable(tester), isTrue);

    Future<void> devient(Map<String, Object?> t, Object? attendue) async {
      taxis = [t];
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(raison(tester), attendue);
      expect(demandable(tester), attendue == null);
    }

    await devient(taxi(abscisseM: 3400), 'Ce taxi vous a déjà dépassé.');
    await devient(taxi(), null);
    await devient(
      taxi(station: true, abscisseM: 0),
      'Ce taxi est encore à la station. Il se demande sur place, ou d\'ailleurs une fois parti.',
    );
    await devient(taxi(nonAJour: true), 'La position de ce taxi n\'est pas à jour.');
    await devient(taxi(), null);
    for (var i = 0; i < 2; i++) {
      await tester.tap(cle('fiche-plus'));
    }
    await tester.pumpAndSettle();
    await devient(taxi(places: 1), 'Il ne reste qu\'une place dans ce taxi.');
    await devient(taxi(places: 0), startsWith('Ce taxi est complet.'));
    expect(marqueur('142'), findsOneWidget);
    // La fiche ouverte demande à garder son taxi dans la liste.
    expect(app.api.requetes.lastWhere((r) => r.path == '/taxis/disponibles').queryParameters, {
      'ouvert': 's-1',
    });

    // Le taxi disparaît (hors service) : la fiche reste, avec la raison et le bouton bloqué.
    taxis = [];
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(raison(tester), startsWith('Ce taxi n\'est plus disponible'));
    expect(find.text('Taxi n° 142'), findsOneWidget);
    expect(find.text('Agdal → Hay Riad · note 4,6'), findsOneWidget);
    expect(demandable(tester), isFalse);
    expect(actif(tester, 'fiche-plus'), isFalse);

    // Il revient : la demande redevient possible.
    await devient(taxi(), null);

    // Réseau coupé : ce n'est pas le taxi qui est parti.
    lister = (_) => const ReponseSimulee(500);
    for (var i = 0; i < 3; i++) {
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    }
    expect(raison(tester), startsWith('Connexion perdue'));
    expect(demandable(tester), isFalse);
    await tester.tap(cle('fiche-fermer'));
    await tester.pumpAndSettle();
    expect(cle('fiche-taxi'), findsNothing);
  });

  testWidgets('« + » est bloqué au nombre de places libres du taxi (RM-05)', (tester) async {
    taxis = [taxi(places: 1)];
    await app.demarrer(tester);
    await ouvrir(tester);
    expect(actif(tester, 'fiche-plus'), isFalse);
    taxis = [taxi(places: 2)];
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(actif(tester, 'fiche-plus'), isTrue);
    await tester.tap(cle('fiche-plus'));
    await tester.pumpAndSettle();
    expect(tester.widget<Text>(cle('fiche-places')).data, '2');
    expect(actif(tester, 'fiche-plus'), isFalse);
  });

  testWidgets('distance et temps : l’estimation du serveur, sinon le tracé à 20 km/h', (
    tester,
  ) async {
    String distance() => tester.widget<Text>(cle('fiche-distance')).data!;
    int recherches() => app.api.nombre('/recherches');
    // Serveur : 9 min 10 s pour ce taxi, arrondi au-dessus comme dans la liste des taxis.
    rechercher = (_) => ReponseSimulee(200, {
      'lignes': <Object?>[],
      'candidats': [
        {
          'serviceId': 's-1',
          'ligneId': 'l-1',
          'ligneNom': 'Agdal → Hay Riad',
          'numeroTaxi': '142',
          'placesLibres': 3,
          'noteChauffeur': 4.6,
          'etaS': 550,
          'nonAJour': false,
          'ageS': 2,
          'position': {'lat': 33.991, 'lon': -6.85},
        },
      ],
    });
    await app.demarrer(tester);
    expect(recherches(), 0); // rien n'est envoyé tant qu'aucune fiche n'est ouverte
    await ouvrir(tester);
    expect(distance(), matches(r'^À 2,[12] km de vous, environ 10 min$'));
    expect(recherches(), 1);
    for (var i = 0; i < 3; i++) {
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    }
    expect(recherches(), 2); // toutes les 15 s, pas à chaque lecture de la carte
    await tester.tap(cle('fiche-fermer'));
    await tester.pumpAndSettle();

    // Sans réponse : environ 850 m à 20 km/h, donc 3 min.
    rechercher = (_) => const ReponseSimulee(500);
    taxis = [taxi(abscisseM: 2300)];
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    await ouvrir(tester);
    expect(distance(), 'À 850 m de vous, environ 3 min');
  });

  testWidgets('fiche ouverte avant la localisation : le temps suit dès que la position arrive', (
    tester,
  ) async {
    app.position.attente = Completer<void>();
    await app.demarrer(tester);
    await tester.tap(marqueur('142'));
    await tester.pumpAndSettle();
    expect(demandable(tester), isFalse);
    expect(cle('fiche-distance'), findsNothing);
    app.position.attente!.complete();
    await tester.pumpAndSettle();
    expect(tester.widget<Text>(cle('fiche-distance')).data, matches(r'environ \d+ min$'));
    expect(demandable(tester), isTrue);
  });

  test('distanceLisible : 50 m près sous 1 km, 100 m près au-delà', () {
    expect([3, 40, 120, 874, 980, 7067].map(distanceLisible), [
      '50 m',
      '50 m',
      '100 m',
      '850 m',
      '1,0 km',
      '7,1 km',
    ]);
  });

  testWidgets('client hors du corridor : bloqué avec la raison', (tester) async {
    app.position.position = const LatLng(33.9716, -6.84); // ≈ 920 m à l'est
    await app.demarrer(tester);
    await ouvrir(tester);
    expect(raison(tester), 'Vous êtes trop loin de la ligne de ce taxi.');
    expect(demandable(tester), isFalse);
  });

  testWidgets('client et taxi à la station : la demande est possible (RM-11)', (tester) async {
    app.position.position = const LatLng(33.9999, -6.85);
    taxis = [taxi(station: true, abscisseM: 40, lat: 33.9996)];
    await app.demarrer(tester);
    await ouvrir(tester);
    expect(raison(tester), isNull);
    expect(demandable(tester), isTrue);
  });

  testWidgets('refus de l’API (409) : message, fiche gardée, nouvelle clé d’idempotence', (
    tester,
  ) async {
    reserver = (_) => const ReponseSimulee(409, {'message': 'Plus aucune place libre'});
    await app.demarrer(tester);
    await ouvrir(tester);
    for (var i = 0; i < 2; i++) {
      await tester.ensureVisible(cle('fiche-demander'));
      await tester.tap(cle('fiche-demander'));
      await tester.pumpAndSettle();
      expect(raison(tester), 'Plus aucune place libre');
      expect(demandable(tester), isTrue);
    }
    final cles = [
      for (final r in app.api.requetes)
        if (r.path == '/reservations' && r.method == 'POST') (r.data as Map)['cleIdempotence'],
    ];
    expect(cles, hasLength(2));
    expect(cles.toSet(), hasLength(2));
  });

  testWidgets('le geste retour ferme la fiche sans quitter l’écran', (tester) async {
    await app.demarrer(tester);
    await ouvrir(tester);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(cle('fiche-taxi'), findsNothing);
    expect(find.text('Où allez-vous ?'), findsOneWidget);
  });

  testWidgets('taxis au même endroit : tous visibles et tous accessibles', (tester) async {
    taxis = [
      for (var i = 0; i < 4; i++)
        taxi(id: 's-$i', numero: '20$i', places: i + 1, station: true, lat: 33.985, abscisseM: 0),
    ];
    await app.demarrer(tester);
    for (var i = 0; i < 4; i++) {
      await ouvrir(tester, '20$i');
      expect(find.text('Taxi n° 20$i'), findsOneWidget);
      await tester.tap(cle('fiche-fermer'));
      await tester.pumpAndSettle();
    }
  });

  testWidgets('deux taxis avec le même numéro : la carte les montre tous les deux', (tester) async {
    taxis = [taxi(), taxi(id: 's-2', places: 1, lat: 33.98)];
    await app.demarrer(tester);
    expect(tester.takeException(), isNull);
    expect(marqueur('142'), findsNWidgets(2));
    await tester.tap(marqueur('142').last);
    await tester.pumpAndSettle();
    expect(find.text('1 place libre'), findsOneWidget);
  });

  group('ecarter', () {
    double plusPetitEcart(List<Offset> o) {
      var m = double.infinity;
      for (var i = 0; i < o.length; i++) {
        for (var j = i + 1; j < o.length; j++) {
          m = math.min(m, (o[i] - o[j]).distance);
        }
      }
      return m;
    }

    test('ne déplace rien quand les points sont assez loin', () {
      const points = [Offset(10, 10), Offset(80, 10), Offset(10, 80)];
      expect(ecarter(points, ecart: 56), points);
    });

    test('30 points confondus : aucun recouvrement, le premier garde sa place', () {
      final points = List.filled(30, const Offset(200, 200));
      final r = ecarter(points, ecart: tailleMarqueurTaxi);
      expect(r.first, points.first);
      expect(plusPetitEcart(r), greaterThanOrEqualTo(tailleMarqueurTaxi - 0.02));
    });

    test('la position de l’utilisateur n’est jamais recouverte', () {
      const moi = Offset(100, 100);
      final r = ecarter(const [Offset(104, 100)], ecart: 48, reserves: const [moi]);
      expect((r.single - moi).distance, greaterThanOrEqualTo(47.98));
    });

    test('au bord de la carte, les places écartées restent dans le cadre', () {
      const cadre = Rect.fromLTWH(28, 28, 300, 300);
      final r = ecarter(List.filled(8, const Offset(30, 30)), ecart: 56, cadre: cadre);
      expect(r.every(cadre.contains), isTrue);
      expect(plusPetitEcart(r), greaterThanOrEqualTo(55.98));
    });
  });
}
