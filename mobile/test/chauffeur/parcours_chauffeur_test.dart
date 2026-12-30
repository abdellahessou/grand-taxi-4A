import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/notifications/enregistrement_push.dart';
import 'package:grand_taxi/notifications/service_push.dart';
import 'package:grand_taxi/app/app.dart';
import 'package:grand_taxi/app/dependances.dart';
import 'package:grand_taxi/auth/session.dart';
import 'package:grand_taxi/auth/stockage_jetons.dart';
import 'package:grand_taxi/chauffeur/alertes_sonores.dart';
import 'package:grand_taxi/chauffeur/appareil.dart';
import 'package:grand_taxi/chauffeur/emetteur_position.dart';
import 'package:grand_taxi/chauffeur/file_actions.dart';
import 'package:grand_taxi/chauffeur/service_courant.dart';
import 'package:grand_taxi/chauffeur/widgets_chauffeur.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/modeles/utilisateur.dart';
import 'package:grand_taxi/position/service_position.dart';
import 'package:grand_taxi/reseau/client_api.dart';
import 'package:grand_taxi/reseau/gestionnaire_jetons.dart';
import 'package:grand_taxi/temps_reel/temps_reel_providers.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_client.dart' show ligneApi, reservationApi;
import '../support/doublures.dart';
import 'emetteur_file_test.dart' show SourceSimulee, StockageMemoireFile;

class AlertesNotees implements AlertesSonores {
  final jouees = <Alerte>[];

  @override
  Future<void> jouer(Alerte alerte) async => jouees.add(alerte);
}

class AppareilSimule implements Appareil {
  bool? ecran;
  int demandesNotifications = 0;

  @override
  Future<bool> demanderNotifications() async {
    demandesNotifications++;
    return true;
  }

  @override
  Future<void> ecranAllume(bool allume) async => ecran = allume;
}

/// Ligne retour, pour la proposition du sens inverse (RM-13).
final ligneRetourApi = {...ligneApi, 'id': 'l-2', 'nom': 'Hay Riad → Agdal', 'sens': 'RETOUR'};

Map<String, Object?> serviceApi({String ligneId = 'l-1', int occupees = 0, int reservees = 0}) => {
  'id': 's-1',
  'vehiculeId': 'v-1',
  'ligneId': ligneId,
  'capacite': 6,
  'placesOccupees': occupees,
  'placesReservees': reservees,
  'aLaStation': false,
};

/// Parcours de l'app chauffeur sans réseau : l'« API » est un état modifié par chaque route.
void main() {
  late ApiSimulee api;
  late FabriqueSimulee fabrique;
  late SourceSimulee gps;
  late AlertesNotees sons;
  late AppareilSimule appareil;
  late StockageMemoireFile file;
  late Map<String, Object?>? service;
  late List<Map<String, Object?>> reservations;
  late DateTime heure;
  var coupe = false;

  // EF-87, EF-88 : clients en attente et proposition en cours.
  late List<Map<String, Object?>> attentes;
  late Map<String, Object?>? proposition;
  late ReponseSimulee Function(RequestOptions r) proposer;
  late ReponseSimulee Function(RequestOptions r) retirer;

  Map<String, Object?> attenteApi(String id, {int nb = 1, int abscisse = 1500, String? blocage}) =>
      {
        'attenteId': id,
        'nbPlaces': nb,
        'pointMontee': {'lat': 34 - abscisse * 9e-6, 'lon': -6.85},
        'abscisseMonteeM': abscisse,
        'distanceM': abscisse - 600,
        'arretDescente': 'Hay Riad',
        'blocage': blocage,
      };

  Map<String, Object?> propositionApi({String etat = 'EN_ATTENTE', int expireDansS = 30}) => {
    'id': 'p-1',
    'etat': etat,
    'nbPlaces': 2,
    'expireDansS': expireDansS,
    'dureeS': 30,
    'pointMontee': {'lat': 33.9865, 'lon': -6.85},
    'abscisseMonteeM': 1500,
    'arretDescente': 'Hay Riad',
  };

  ReponseSimulee serveur(RequestOptions r) {
    if (coupe) coupureReseau(r);
    final chemin = r.path;
    if (chemin == '/auth/deconnexion') return const ReponseSimulee(204);
    if (chemin == '/lignes') return ReponseSimulee(200, [ligneApi, ligneRetourApi]);
    if (chemin == '/lignes/l-1') return ReponseSimulee(200, ligneApi);
    if (chemin == '/lignes/l-2') return ReponseSimulee(200, ligneRetourApi);
    if (chemin == '/parametres/publics') {
      return const ReponseSimulee(200, {
        'corridor_m': 300,
        'position_mouvement_s': 5,
        'position_arret_s': 15,
        'arret_vitesse_kmh': 5,
        'terminus_distance_m': 300,
      });
    }
    if (chemin == '/services/vehicules') {
      return const ReponseSimulee(200, [
        {'id': 'v-1', 'immatriculation': '12345-A-1', 'numeroTaxi': '142', 'capacite': 6},
      ]);
    }
    if (chemin == '/services' && r.method == 'POST') {
      final libres = (r.data as Map)['placesLibres'] as int;
      service = serviceApi(occupees: 6 - libres);
      return ReponseSimulee(201, service);
    }
    if (chemin == '/services/courant') {
      return service == null
          ? const ReponseSimulee(404, {'message': 'Aucun service en cours'})
          : ReponseSimulee(200, service);
    }
    if (chemin == '/services/courant/reservations') return ReponseSimulee(200, reservations);
    if (chemin == '/services/courant/clients-en-attente') {
      return ReponseSimulee(200, {'clients': attentes, 'indisponible': null});
    }
    if (chemin == '/services/courant/proposition') {
      return proposition == null ? const ReponseSimulee(404) : ReponseSimulee(200, proposition);
    }
    if (chemin == '/propositions') return proposer(r);
    if (chemin == '/propositions/p-1/annuler') return retirer(r);
    if (chemin == '/services/courant/places') {
      final delta = (r.data as Map)['delta'] as int;
      service = {...service!, 'placesOccupees': (service!['placesOccupees']! as int) + delta};
      return ReponseSimulee(200, service);
    }
    if (chemin == '/services/courant/terminus') {
      final terminees = [for (final x in reservations) x['id']];
      reservations = [];
      service = serviceApi();
      return ReponseSimulee(200, {'service': service, 'terminees': terminees});
    }
    if (chemin == '/services/courant/ligne') {
      service = serviceApi(ligneId: (r.data as Map)['ligneId'] as String);
      return ReponseSimulee(200, service);
    }
    if (chemin == '/services/courant/fin') {
      final s = service;
      service = null;
      return ReponseSimulee(200, s);
    }
    final action = RegExp(r'^/reservations/([^/]+)/(.+)$').firstMatch(chemin);
    if (action != null) {
      final id = action.group(1)!;
      final etat = switch (action.group(2)) {
        'accepter' => 'ACCEPTEE',
        'refuser' => 'REFUSEE',
        'prise-en-charge' => 'A_BORD',
        'depose' => 'TERMINEE',
        'absent' => 'NON_PRESENTE',
        _ => 'ANNULEE',
      };
      // Option B (6-A) : l'API n'envoie le prénom que de l'acceptation à la dépose.
      final r = {
        ...reservationApi(id: id, etat: etat),
        if (etat == 'ACCEPTEE' || etat == 'A_BORD') 'prenomClient': 'Salma',
      };
      reservations = [
        for (final x in reservations)
          if (x['id'] != id) x,
        if (etat == 'ACCEPTEE' || etat == 'A_BORD') r,
      ];
      final aBord = etat == 'A_BORD' ? 2 : 0;
      service = serviceApi(
        occupees: (service!['placesOccupees']! as int) + aBord,
        reservees: etat == 'ACCEPTEE' ? 2 : 0,
      );
      return ReponseSimulee(200, r);
    }
    return const ReponseSimulee(404);
  }

  setUp(() {
    api = ApiSimulee(serveur);
    fabrique = FabriqueSimulee();
    gps = SourceSimulee();
    sons = AlertesNotees();
    appareil = AppareilSimule();
    file = StockageMemoireFile();
    service = null;
    reservations = [];
    coupe = false;
    attentes = [];
    proposition = null;
    proposer = (_) {
      service = serviceApi(reservees: 2);
      return ReponseSimulee(201, proposition = propositionApi());
    };
    retirer = (_) {
      service = serviceApi();
      proposition = null;
      return ReponseSimulee(200, propositionApi(etat: 'ANNULEE'));
    };
    heure = DateTime.utc(2026, 12, 13, 10);
    ServiceCourantNotifier.maintenant = () => heure;
    addTearDown(() => ServiceCourantNotifier.maintenant = DateTime.now);
  });

  Future<ProviderContainer> demarrer(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.5;
    addTearDown(tester.view.reset);
    final stockage = StockageMemoire()
      ..session = const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(id: 'u-9', telephone: '+212610000002', role: 'CHAUFFEUR'),
      );
    final jetons = GestionnaireJetons(
      stockage: stockage,
      dioSansJeton: Dio(optionsDeBase('http://api.test'))..httpClientAdapter = api,
    );
    final container = ProviderContainer(
      overrides: [
        saveurProvider.overrideWithValue(Saveur.chauffeur),
        stockageJetonsProvider.overrideWithValue(stockage),
        gestionnaireJetonsProvider.overrideWithValue(jetons),
        dioProvider.overrideWithValue(creerDio('http://api.test', jetons)..httpClientAdapter = api),
        fabriquePriseSocketProvider.overrideWithValue(fabrique.call),
        tuilesActiveesProvider.overrideWithValue(false),
        servicePositionProvider.overrideWithValue(PositionSimulee()),
        sourcePositionChauffeurProvider.overrideWithValue(gps),
        alertesSonoresProvider.overrideWithValue(sons),
        appareilProvider.overrideWithValue(appareil),
        stockageFileProvider.overrideWithValue(file),
        servicePushProvider.overrideWithValue(const AucunPush()),
      ],
      retry: (_, _) => null,
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const GrandTaxiApp()),
    );
    await tester.pumpAndSettle();
    return container;
  }

  /// Un point GPS, puis l'accusé du serveur avec l'abscisse donnée.
  Future<void> rouler(WidgetTester tester, {required int abscisse, double vitesse = 30}) async {
    // La cadence d'envoi (5 s en mouvement, 15 s à l'arrêt) est échue.
    heure = heure.add(const Duration(seconds: 20));
    fabrique.derniere!.accuser = (_, _) => {'ok': true, 'abscisse': abscisse, 'aLaStation': false};
    gps.flux.add(FixGps(const LatLng(33.995, -6.85), vitesse));
    // Point GPS, envoi, accusé, puis nouvel état : quelques images.
    await tester.pumpAndSettle();
  }

  Future<void> appuyer(WidgetTester tester, String cle) async {
    await tester.ensureVisible(find.byKey(Key(cle)));
    await tester.tap(find.byKey(Key(cle)));
    await tester.pumpAndSettle();
  }

  Future<void> appuiLong(WidgetTester tester, String cle) async {
    await tester.ensureVisible(find.byKey(Key(cle)));
    await tester.longPress(find.byKey(Key(cle)));
    await tester.pumpAndSettle();
  }

  testWidgets('démarrage : véhicule choisi seul, places au départ, puis écran en route', (
    tester,
  ) async {
    await demarrer(tester);
    expect(find.text('Démarrer le service'), findsOneWidget);
    // Un seul véhicule : pas de choix à faire (D1 a).
    expect(find.text('MON VÉHICULE'), findsNothing);
    await appuyer(tester, 'ligne-l-1');
    await appuyer(tester, 'places-moins');
    await appuyer(tester, 'places-moins');
    expect(find.text('2 passagers déjà à bord'), findsOneWidget);
    await appuyer(tester, 'bouton-demarrer');
    expect(find.text('En service · Agdal → Hay Riad'), findsOneWidget);
    expect(tester.widget<Text>(find.byKey(const Key('places-libres'))).data, '4');
    // Le service démarre l'envoi de la position et garde l'écran allumé.
    expect(gps.flux.hasListener, isTrue);
    expect(appareil.ecran, isTrue);
    expect(appareil.demandesNotifications, 1);

    // MONTÉ : une place de moins, sans saisie.
    await appuyer(tester, 'bouton-monte');
    expect(tester.widget<Text>(find.byKey(const Key('places-libres'))).data, '3');

    // Fin de service : un simple appui ne fait rien, l'appui long ferme le service.
    await appuyer(tester, 'bouton-fin-service');
    expect(service, isNotNull);
    await appuiLong(tester, 'bouton-fin-service');
    expect(find.text('Démarrer le service'), findsOneWidget);
    expect(gps.flux.hasListener, isFalse);
    expect(appareil.ecran, isFalse);
  });

  /// Retient la prochaine réponse à [chemin], calculée par le serveur tout de suite, jusqu'à ce
  /// que le test la libère : c'est une réponse partie avant l'action suivante du chauffeur.
  Completer<void> retenir(String chemin) {
    final libre = Completer<void>();
    var faite = false;
    api.serveur = (r) async {
      final reponse = serveur(r);
      if (r.path == chemin && !faite) {
        faite = true;
        await libre.future;
      }
      return reponse;
    };
    return libre;
  }

  group('n° 15 : une réponse partie avant la fin du service ne rouvre pas l’écran', () {
    final enService = find.text('En service · Agdal → Hay Riad');
    final horsService = find.text('Démarrer le service');

    /// [declencher] fait partir la requête retenue ; le chauffeur finit alors son service.
    Future<void> verifier(
      WidgetTester tester, {
      required String chemin,
      required Future<void> Function() declencher,
    }) async {
      service = serviceApi();
      await demarrer(tester);
      expect(enService, findsOneWidget);
      final libre = retenir(chemin);
      await declencher();
      await appuiLong(tester, 'bouton-fin-service');
      expect(service, isNull);
      expect(horsService, findsOneWidget);
      libre.complete();
      await tester.pumpAndSettle();
      expect(horsService, findsOneWidget);
      expect(enService, findsNothing);
      expect(gps.flux.hasListener, isFalse, reason: 'position plus envoyée');
      expect(appareil.ecran, isFalse);

      // Un vrai nouveau service s'ouvre toujours.
      await appuyer(tester, 'ligne-l-1');
      await appuyer(tester, 'bouton-demarrer');
      expect(enService, findsOneWidget);
      expect(gps.flux.hasListener, isTrue);
    }

    testWidgets('relecture après un événement du temps réel', (tester) async {
      await verifier(
        tester,
        chemin: '/services/courant',
        declencher: () async {
          fabrique.derniere!.pousser('reservation', reservationApi(id: 'r-7', etat: 'EXPIREE'));
          await tester.pump();
        },
      );
    });

    testWidgets('relecture complète après une reconnexion', (tester) async {
      await verifier(
        tester,
        chemin: '/services/courant/reservations',
        declencher: () async {
          fabrique.derniere!.emettre('disconnect', 'transport close');
          await tester.pump();
          fabrique.derniere!.emettre('connect');
          await tester.pumpAndSettle();
        },
      );
    });

    testWidgets('correction des places (MONTÉ)', (tester) async {
      await verifier(
        tester,
        chemin: '/services/courant/places',
        declencher: () => appuyer(tester, 'bouton-monte'),
      );
    });

    testWidgets('événement en retard du service fermé', (tester) async {
      service = serviceApi();
      await demarrer(tester);
      await appuiLong(tester, 'bouton-fin-service');
      fabrique.derniere!
        ..pousser('demande', reservationApi())
        ..pousser('reservation', reservationApi(etat: 'A_BORD'))
        ..pousser('attente', {'reservationId': 'r-1', 'absentPossibleDansS': 1})
        ..pousser('deviation', {'serviceId': 's-1', 'enDeviation': true});
      await tester.pumpAndSettle(const Duration(seconds: 1));
      expect(horsService, findsOneWidget);
    });

    testWidgets('lecture « aucun service » en retard : le service démarré reste ouvert', (
      tester,
    ) async {
      await demarrer(tester);
      final libre = retenir('/services/courant');
      fabrique.derniere!.emettre('disconnect', 'transport close');
      await tester.pump();
      fabrique.derniere!.emettre('connect');
      await tester.pumpAndSettle();
      await appuyer(tester, 'ligne-l-1');
      await appuyer(tester, 'bouton-demarrer');
      expect(enService, findsOneWidget);
      libre.complete();
      await tester.pumpAndSettle();
      expect(enService, findsOneWidget);
    });
  });

  testWidgets('demande : son, compte à rebours, ACCEPTER, prise en charge, À BORD, DÉPOSÉ', (
    tester,
  ) async {
    service = serviceApi();
    await demarrer(tester);
    await rouler(tester, abscisse: 600);
    expect(find.text('En service · Agdal → Hay Riad'), findsOneWidget);

    fabrique.derniere!.pousser('demande', reservationApi());
    await tester.pumpAndSettle();
    expect(sons.jouees, [Alerte.demande]);
    expect(find.text('Nouvelle demande'), findsOneWidget);
    expect(find.text('2 places'), findsOneWidget);
    // Prise en charge à 1 000 m, taxi à 600 m : 400 m devant ; dépose à Hay Riad.
    expect(find.text('Station Agdal · 400 m devant'), findsOneWidget);
    expect(find.text('Va à Hay Riad, sur votre ligne'), findsOneWidget);
    expect(find.text('Expire dans 30 s'), findsOneWidget);
    heure = heure.add(const Duration(seconds: 12));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Expire dans 18 s'), findsOneWidget);

    // Pas de prénom dans la demande : le client n'est pas encore accepté.
    expect(find.textContaining('Salma'), findsNothing);
    await appuyer(tester, 'bouton-accepter');
    expect(api.nombre('/reservations/r-1/accepter'), 1);
    expect(find.byKey(const Key('bouton-a-bord')), findsOneWidget);
    expect(find.text('Client : Salma'), findsOneWidget);
    // ABSENT n'est possible qu'après l'attente au point (RM-07), annoncée par le serveur.
    expect(find.text('possible après l\'attente au point de prise en charge'), findsOneWidget);
    fabrique.derniere!.pousser('attente', {'reservationId': 'r-1', 'absentPossibleDansS': 180});
    await tester.pumpAndSettle();
    expect(sons.jouees.last, Alerte.clientAuPoint);
    expect(find.text('possible dans 3:00'), findsOneWidget);

    // Abandon : visible seulement à l'arrêt.
    await rouler(tester, abscisse: 990, vitesse: 30);
    expect(find.byKey(const Key('bouton-abandonner')), findsNothing);
    await rouler(tester, abscisse: 995, vitesse: 0);
    expect(find.byKey(const Key('bouton-abandonner')), findsOneWidget);

    await appuyer(tester, 'bouton-a-bord');
    expect(api.nombre('/reservations/r-1/prise-en-charge'), 1);
    expect(find.text('Dépose · Hay Riad'), findsOneWidget);
    await appuyer(tester, 'bouton-depose');
    expect(api.nombre('/reservations/r-1/depose'), 1);
    expect(find.text('Dépose confirmée.'), findsOneWidget);
    // Le message ne cache aucune commande : « Fin de service » reste à toucher.
    expect(
      tester.getRect(find.text('Dépose confirmée.')).bottom,
      lessThan(tester.getRect(find.byKey(const Key('places-libres'))).top),
    );
    expect(find.byKey(const Key('bouton-fin-service')).hitTestable(), findsOneWidget);
    expect(find.byKey(const Key('bouton-depose')), findsNothing);
  });

  testWidgets('6-D : à la reconnexion, le compte à rebours reprend sans rejouer le son', (
    tester,
  ) async {
    service = serviceApi(reservees: 2);
    reservations = [reservationApi(etat: 'EN_APPROCHE')];
    await demarrer(tester);
    await rouler(tester, abscisse: 990, vitesse: 0);
    fabrique.derniere!.pousser('attente', {'reservationId': 'r-1', 'absentPossibleDansS': 120});
    await tester.pumpAndSettle();
    expect(find.text('possible dans 2:00'), findsOneWidget);
    expect(sons.jouees, [Alerte.clientAuPoint]);

    // 40 s plus tard, le serveur renvoie l'attente avec le temps qui reste.
    heure = heure.add(const Duration(seconds: 40));
    fabrique.derniere!.pousser('attente', {'reservationId': 'r-1', 'absentPossibleDansS': 80});
    await tester.pumpAndSettle();
    expect(find.text('possible dans 1:20'), findsOneWidget);
    expect(sons.jouees, [Alerte.clientAuPoint]);
  });

  testWidgets('RM-16 (6-C) : bandeau de déviation par l’accusé et par l’événement, sans son', (
    tester,
  ) async {
    service = serviceApi();
    await demarrer(tester);
    await rouler(tester, abscisse: 600);
    expect(find.byKey(const Key('bandeau-deviation')), findsNothing);

    // Accusé de position avec enDeviation : bandeau.
    heure = heure.add(const Duration(seconds: 20));
    fabrique.derniere!.accuser = (_, _) => {
      'ok': true,
      'abscisse': 600,
      'aLaStation': false,
      'horsTrace': true,
      'enDeviation': true,
    };
    gps.flux.add(FixGps(const LatLng(33.995, -6.84), 30));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('bandeau-deviation')), findsOneWidget);
    expect(find.text("Hors ligne : vous n'êtes plus proposé aux clients"), findsOneWidget);
    expect(sons.jouees, isEmpty, reason: 'version réduite : pas de son distinct');

    // Événement de retour sur la ligne : le bandeau disparaît.
    fabrique.derniere!.pousser('deviation', {'serviceId': 's-1', 'enDeviation': false});
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('bandeau-deviation')), findsNothing);
    fabrique.derniere!.pousser('deviation', {'serviceId': 's-1', 'enDeviation': true});
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('bandeau-deviation')), findsOneWidget);
  });

  testWidgets('demande annulée par le client : son distinct, retour à l’écran en route', (
    tester,
  ) async {
    service = serviceApi();
    await demarrer(tester);
    fabrique.derniere!.pousser('demande', reservationApi());
    await tester.pumpAndSettle();
    expect(find.text('Nouvelle demande'), findsOneWidget);
    fabrique.derniere!.pousser('reservation', reservationApi(etat: 'ANNULEE', motif: 'CLIENT'));
    await tester.pumpAndSettle();
    expect(sons.jouees, [Alerte.demande, Alerte.annulee]);
    expect(find.text('Nouvelle demande'), findsNothing);
    expect(find.byKey(const Key('bouton-monte')), findsOneWidget);
  });

  testWidgets('hors ligne : MONTÉ grisé, DÉPOSÉ mis en file puis envoyé à la reconnexion', (
    tester,
  ) async {
    service = serviceApi(occupees: 2);
    reservations = [reservationApi(etat: 'A_BORD')];
    await demarrer(tester);
    expect(find.text('Dépose · Hay Riad'), findsOneWidget);

    coupe = true;
    fabrique.derniere!.emettre('disconnect', 'transport close');
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('bandeau-hors-ligne')), findsOneWidget);
    final monte = tester.widget<GrosBouton>(find.byKey(const Key('bouton-monte')));
    expect(monte.surAppui, isNull);

    await appuyer(tester, 'bouton-depose');
    expect(
      find.text('Dépose enregistrée : elle sera envoyée au retour du réseau.'),
      findsOneWidget,
    );
    expect(find.text('1 dépose en attente du réseau'), findsOneWidget);
    expect(file.valeur, '["r-1"]');

    // Retour du réseau : la reconnexion relit l'état et rejoue la file.
    coupe = false;
    fabrique.derniere!.emettre('connect');
    await tester.pumpAndSettle();
    expect(api.nombre('/reservations/r-1/depose'), 2);
    expect(file.valeur, isNull);
    expect(find.text('1 dépose en attente du réseau'), findsNothing);
  });

  testWidgets('terminus : visible près de la fin, appui long, puis ligne du sens inverse', (
    tester,
  ) async {
    service = serviceApi(occupees: 2);
    reservations = [reservationApi(etat: 'A_BORD')];
    await demarrer(tester);
    // Ligne de 5 000 m : à 4 600 m, le terminus est à 400 m, au-delà des 300 m.
    await rouler(tester, abscisse: 4600);
    expect(find.byKey(const Key('bouton-terminus')), findsNothing);
    await rouler(tester, abscisse: 4800);
    expect(find.text('Terminus dans 200 m'), findsOneWidget);
    // Un simple appui ne fait rien.
    await appuyer(tester, 'bouton-terminus');
    expect(api.nombre('/services/courant/terminus'), 0);
    await appuiLong(tester, 'bouton-terminus');
    expect(api.nombre('/services/courant/terminus'), 1);
    expect(tester.widget<Text>(find.byKey(const Key('places-libres'))).data, '6');
    expect(find.text('Repartir dans l\'autre sens ?'), findsOneWidget);
    await appuyer(tester, 'bouton-ligne-inverse');
    expect(service!['ligneId'], 'l-2');
    expect(find.text('En service · Hay Riad → Agdal'), findsOneWidget);
    expect(find.text('Repartir dans l\'autre sens ?'), findsNothing);
  });

  group('EF-85 : carte du chauffeur', () {
    Finder arret(String nom) => find.byWidgetPredicate((w) => w is Tooltip && w.message == nom);
    LatLng centre(WidgetTester tester) => MapCamera.of(
      tester.element(
        find.descendant(of: find.byType(FlutterMap), matching: find.byType(MarkerLayer)).first,
      ),
    ).center;

    testWidgets('dès le choix de la ligne : tracé, arrêts et position, sans rien envoyer', (
      tester,
    ) async {
      await demarrer(tester);
      expect(find.byType(FlutterMap), findsNothing);
      await appuyer(tester, 'ligne-l-1');
      expect(find.byKey(const Key('carte-ligne')), findsOneWidget);
      expect(arret('Station Agdal'), findsOneWidget);
      expect(arret('Hay Riad'), findsOneWidget);
      expect(find.byKey(const Key('mon-taxi')), findsOneWidget);
      // La position reste sur le téléphone tant que le service n'est pas ouvert.
      expect(gps.flux.hasListener, isFalse);
      expect(fabrique.derniere!.emissions, isEmpty);
      // Une autre ligne : la carte suit le choix.
      await appuyer(tester, 'ligne-l-2');
      expect(find.byType(FlutterMap), findsOneWidget);
    });

    testWidgets('la ligne choisie et sa carte sont entières à l’écran, même sur un petit', (
      tester,
    ) async {
      await demarrer(tester);
      for (final taille in const [Size(411, 914), Size(360, 740)]) {
        tester.view.physicalSize = taille * tester.view.devicePixelRatio;
        await tester.pumpAndSettle();
        for (final l in ['ligne-l-1', 'ligne-l-2']) {
          await appuyer(tester, l);
          await tester.pumpAndSettle();
          final zone = tester.getRect(
            find.ancestor(
              of: find.byKey(const Key('carte-ligne')),
              matching: find.byType(SingleChildScrollView),
            ),
          );
          final nom = tester.getRect(find.byKey(Key(l)));
          final carte = tester.getRect(find.byKey(const Key('carte-ligne')));
          expect(nom.top, greaterThanOrEqualTo(zone.top - 0.5), reason: '$l $taille');
          expect(carte.bottom, lessThanOrEqualTo(zone.bottom + 0.5), reason: '$l $taille');
          expect(carte.top, greaterThanOrEqualTo(nom.bottom));
        }
      }
    });

    testWidgets('en route : la carte suit le taxi ; déplacée à la main, elle se recentre', (
      tester,
    ) async {
      service = serviceApi();
      await demarrer(tester);
      expect(find.byKey(const Key('mon-taxi')), findsNothing);
      await rouler(tester, abscisse: 600);
      expect(find.byKey(const Key('mon-taxi')), findsOneWidget);
      expect(centre(tester).latitude, closeTo(33.995, 1e-6));
      expect(find.byKey(const Key('bouton-recentrer')), findsNothing);

      await tester.drag(find.byType(FlutterMap), const Offset(0, 120));
      await tester.pumpAndSettle();
      expect(centre(tester).latitude, isNot(closeTo(33.995, 1e-4)));
      final bouton = find.byKey(const Key('bouton-recentrer'));
      expect(tester.getSize(bouton).shortestSide, greaterThanOrEqualTo(56));
      await tester.tap(bouton);
      await tester.pumpAndSettle();
      expect(centre(tester).latitude, closeTo(33.995, 1e-6));
      expect(bouton, findsNothing);
    });

    testWidgets('MONTÉ, DESCENDU et les places restent visibles sans défiler, même au pire', (
      tester,
    ) async {
      service = serviceApi(occupees: 2);
      reservations = [reservationApi(etat: 'A_BORD')];
      await demarrer(tester);
      await rouler(tester, abscisse: 4800); // dépose et terminus à la fois
      tester.view.physicalSize = const Size(360 * 2.5, 640 * 2.5); // petit téléphone
      await tester.pumpAndSettle();
      for (final c in ['places-libres', 'bouton-monte', 'bouton-descendu']) {
        final r = tester.getRect(find.byKey(Key(c)));
        expect(r.top, greaterThanOrEqualTo(0), reason: c);
        expect(r.bottom, lessThanOrEqualTo(640), reason: c);
      }
      expect(tester.getSize(find.byKey(const Key('bouton-monte'))).height, 104);
      expect(tester.getSize(find.byType(FlutterMap)).height, greaterThan(120));
    });
  });

  testWidgets('D4 a : écran allumé pendant le service seulement, éteint à la déconnexion', (
    tester,
  ) async {
    service = serviceApi();
    final container = await demarrer(tester);
    expect(appareil.ecran, isTrue);
    // Futur lancé dans la zone de test : on fait avancer les images avant de l'attendre.
    final deconnexion = container.read(sessionProvider.notifier).deconnecter();
    await tester.pumpAndSettle();
    await deconnexion;
    expect(find.text('Connexion'), findsOneWidget);
    expect(appareil.ecran, isFalse);
    expect(gps.flux.hasListener, isFalse);
  });

  group('EF-87 et EF-88 : clients en attente et proposition', () {
    Finder cle(String c) => find.byKey(Key(c));
    String texte(WidgetTester tester, String c) => tester.widget<Text>(cle(c)).data!;
    bool actif(WidgetTester tester, String c) => tester.widget<GrosBouton>(cle(c)).surAppui != null;

    /// Taxi en route, 600 m après la station, avec les clients donnés.
    Future<ProviderContainer> enRoute(
      WidgetTester tester,
      List<Map<String, Object?>> clients,
    ) async {
      service = serviceApi();
      attentes = clients;
      final c = await demarrer(tester);
      await rouler(tester, abscisse: 600);
      return c;
    }

    Future<void> pousser(WidgetTester tester, String etat) async {
      proposition = null;
      service = serviceApi();
      fabrique.derniere!.pousser('proposition', propositionApi(etat: etat, expireDansS: 0));
      await tester.pumpAndSettle();
    }

    testWidgets('marqueur d’au moins 56 px avec les places ; la fiche montre le plus proche', (
      tester,
    ) async {
      await enRoute(tester, [attenteApi('a', nb: 2, abscisse: 900), attenteApi('b')]);
      for (final (id, n) in [('a', '2'), ('b', '1')]) {
        expect(tester.getSize(cle('client-$id')).shortestSide, greaterThanOrEqualTo(56));
        expect(find.descendant(of: cle('client-$id'), matching: find.text(n)), findsOneWidget);
      }
      expect(texte(tester, 'client-titre'), '2 places · à 300 m');
      expect(texte(tester, 'client-trajet'), 'Station Agdal → Hay Riad');
      expect(tester.getSize(cle('bouton-proposer')).height, greaterThanOrEqualTo(72));
      expect(tester.getSize(cle('bouton-suivant')).height, greaterThanOrEqualTo(72));
    });

    testWidgets('toucher un client le choisit ; « Suivant » passe au client d’après', (
      tester,
    ) async {
      await enRoute(tester, [
        attenteApi('a', abscisse: 900),
        attenteApi('b', nb: 3, abscisse: 1200),
        attenteApi('c', nb: 2, abscisse: 1500),
      ]);
      await tester.tap(cle('client-b'));
      await tester.pumpAndSettle();
      expect(texte(tester, 'client-titre'), '3 places · à 600 m');
      await appuyer(tester, 'bouton-suivant');
      expect(texte(tester, 'client-titre'), '2 places · à 900 m');
      await appuyer(tester, 'bouton-suivant');
      expect(texte(tester, 'client-titre'), '1 place · à 300 m');
      attentes = [attenteApi('loin', abscisse: 3419)];
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(texte(tester, 'client-titre'), '1 place · à 2,8 km');
      attentes = [
        for (final (i, x) in ['a', 'b', 'c'].indexed) attenteApi(x, abscisse: 900 + 300 * i),
      ];
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();

      // Le client choisi disparaît : la fiche revient au plus proche.
      await tester.tap(cle('client-c'));
      await tester.pumpAndSettle();
      attentes = [attenteApi('a', abscisse: 900)];
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(texte(tester, 'client-titre'), '1 place · à 300 m');
      expect(cle('bouton-suivant'), findsNothing);
    });

    testWidgets('clients au même endroit : chacun reste accessible sur la carte', (tester) async {
      await enRoute(tester, [
        for (var i = 1; i <= 5; i++) attenteApi('c$i', nb: i, abscisse: 1000),
      ]);
      for (var i = 5; i >= 1; i--) {
        await tester.tap(cle('client-c$i'));
        await tester.pumpAndSettle();
        expect(texte(tester, 'client-titre'), startsWith('$i place'));
      }
    });

    testWidgets('PROPOSER : places bloquées, compte à rebours, puis Oui avec son propre son', (
      tester,
    ) async {
      await enRoute(tester, [attenteApi('a', nb: 2)]);
      await appuyer(tester, 'bouton-proposer');
      expect(api.requetes.lastWhere((r) => r.path == '/propositions').data, {'attenteId': 'a'});
      expect(texte(tester, 'proposition-attente'), '2 places proposées · 30 s');
      expect(texte(tester, 'places-libres'), '4');
      expect(cle('bouton-proposer'), findsNothing);
      expect(cle('client-a'), findsNothing);
      expect(cle('client-propose'), findsOneWidget);
      heure = heure.add(const Duration(seconds: 10));
      await tester.pump(const Duration(milliseconds: 500));
      expect(texte(tester, 'proposition-attente'), '2 places proposées · 20 s');

      // Oui : la réservation arrive déjà acceptée, et l'écran de prise en charge s'ouvre.
      proposition = null;
      final r = {...reservationApi(etat: 'ACCEPTEE'), 'prenomClient': 'Salma'};
      reservations = [r];
      fabrique.derniere!.pousser('proposition', propositionApi(etat: 'ACCEPTEE'));
      fabrique.derniere!.pousser('reservation', r);
      await tester.pumpAndSettle();
      expect(sons.jouees, [Alerte.propositionAcceptee]);
      expect(cle('bouton-proposer'), findsNothing);
      expect(find.textContaining('Salma'), findsOneWidget);
    });

    for (final (etat, message) in [
      ('REFUSEE', 'Le client a dit non.'),
      ('EXPIREE', 'Le client n\'a pas répondu.'),
      ('ANNULEE', 'Ce client ne cherche plus de taxi.'),
    ]) {
      testWidgets('proposition $etat : son, message, places rendues', (tester) async {
        await enRoute(tester, [attenteApi('a', nb: 2)]);
        await appuyer(tester, 'bouton-proposer');
        attentes = [];
        await pousser(tester, etat);
        expect(sons.jouees, [Alerte.annulee]);
        expect(find.text(message), findsOneWidget);
        expect(texte(tester, 'places-libres'), '6');
        expect(cle('proposition-attente'), findsNothing);
        // Un événement en retard ne la rouvre pas.
        fabrique.derniere!.pousser('proposition', propositionApi());
        await tester.pumpAndSettle();
        expect(cle('proposition-attente'), findsNothing);
      });
    }

    testWidgets('le chauffeur retire sa proposition', (tester) async {
      await enRoute(tester, [attenteApi('a', nb: 2)]);
      await appuyer(tester, 'bouton-proposer');
      await appuyer(tester, 'bouton-retirer');
      expect(api.nombre('/propositions/p-1/annuler'), 1);
      expect(cle('proposition-attente'), findsNothing);
      expect(texte(tester, 'places-libres'), '6');
      expect(sons.jouees, isEmpty);
    });

    testWidgets('à la station : les clients d’ailleurs se voient, PROPOSER est bloqué', (
      tester,
    ) async {
      await enRoute(tester, [
        attenteApi('ici', abscisse: 620),
        attenteApi('loin', blocage: 'STATION'),
      ]);
      expect(actif(tester, 'bouton-proposer'), isTrue);
      await tester.tap(cle('client-loin'));
      await tester.pumpAndSettle();
      expect(texte(tester, 'client-raison'), 'Quittez la station pour proposer à ce client');
      expect(actif(tester, 'bouton-proposer'), isFalse);
      expect(api.nombre('/propositions'), 0);
    });

    testWidgets('refus de l’API : le message s’affiche et la liste est relue', (tester) async {
      await enRoute(tester, [attenteApi('a')]);
      proposer = (_) {
        attentes = [];
        return const ReponseSimulee(409, {'message': 'Ce client ne cherche plus de taxi'});
      };
      await appuyer(tester, 'bouton-proposer');
      expect(find.text('Ce client ne cherche plus de taxi'), findsOneWidget);
      expect(cle('fiche-client'), findsNothing);
    });

    testWidgets('app rouverte : la proposition en attente est reprise', (tester) async {
      proposition = propositionApi(expireDansS: 12);
      service = serviceApi(reservees: 2);
      await demarrer(tester);
      expect(texte(tester, 'proposition-attente'), '2 places proposées · 12 s');
    });

    testWidgets('fermée pendant une coupure : la reconnexion remet l’écran à jour', (tester) async {
      await enRoute(tester, [attenteApi('a', nb: 2)]);
      await appuyer(tester, 'bouton-proposer');
      fabrique.derniere!.emettre('disconnect', 'transport close');
      await tester.pumpAndSettle();
      proposition = null;
      service = serviceApi();
      fabrique.derniere!.emettre('connect');
      await tester.pumpAndSettle();
      expect(cle('proposition-attente'), findsNothing);
      expect(texte(tester, 'places-libres'), '6');
      expect(actif(tester, 'bouton-proposer'), isTrue);
    });

    testWidgets('la liste n’est relue que sur l’écran « En route »', (tester) async {
      await enRoute(tester, []);
      int lectures() => api.nombre('/services/courant/clients-en-attente');
      final debut = lectures();
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(lectures(), debut + 1);
      await appuiLong(tester, 'bouton-fin-service');
      final fin = lectures();
      await tester.pump(const Duration(seconds: 30));
      expect(lectures(), fin);
    });

    testWidgets('petit téléphone : fiche, places, MONTÉ et DESCENDU visibles sans défiler', (
      tester,
    ) async {
      await enRoute(tester, [attenteApi('a', nb: 2), attenteApi('b', blocage: 'STATION')]);
      tester.view.physicalSize = const Size(360 * 2.5, 640 * 2.5);
      await tester.pumpAndSettle();
      for (final c in ['bouton-proposer', 'places-libres', 'bouton-monte', 'bouton-descendu']) {
        expect(tester.getRect(cle(c)).bottom, lessThanOrEqualTo(640), reason: c);
      }
      expect(tester.takeException(), isNull);
      expect(tester.getSize(find.byType(FlutterMap)).height, greaterThan(120));
    });
  });
}
