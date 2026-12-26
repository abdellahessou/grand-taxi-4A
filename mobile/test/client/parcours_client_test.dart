import 'package:dio/dio.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/client/reservation_courante.dart';
import 'package:grand_taxi/modeles/reservation.dart';
import 'package:grand_taxi/position/service_position.dart';
import 'package:grand_taxi/temps_reel/client_temps_reel.dart';
import 'package:grand_taxi/temps_reel/temps_reel_providers.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_client.dart';
import '../support/doublures.dart';

/// Parcours de l'app client (5B) contre une API et un socket simulés.
void main() {
  late AppClientSimulee app;
  // État du « serveur ».
  Map<String, Object?>? courante;
  late List<Map<String, Object?>> candidats;
  late ReponseSimulee Function(RequestOptions r) reserver;
  late ReponseSimulee Function(RequestOptions r) descendre;
  final horloge = DateTime.utc(2026, 12, 13, 10, 0, 0);

  ReponseSimulee serveur(RequestOptions r) => switch ((r.method, r.path)) {
    ('GET', '/lignes') => const ReponseSimulee(200, [ligneApi]),
    ('GET', '/lignes/l-1') => const ReponseSimulee(200, ligneApi),
    ('GET', '/parametres/publics') => const ReponseSimulee(200, {
      'corridor_m': 300,
      'position_mouvement_s': 5,
      'position_arret_s': 15,
    }),
    ('GET', '/reservations/courante') =>
      courante == null
          ? const ReponseSimulee(404, {'message': 'Aucune réservation en cours'})
          : ReponseSimulee(200, courante),
    ('POST', '/recherches') => ReponseSimulee(200, rechercheApi(candidats)),
    ('POST', '/reservations') => reserver(r),
    ('POST', '/reservations/r-1/annuler') => ReponseSimulee(
      200,
      courante = reservationApi(etat: 'ANNULEE', motif: 'CLIENT'),
    ),
    ('PATCH', '/reservations/r-1/point-depose') => descendre(r),
    ('POST', '/reservations/r-1/evaluation') => const ReponseSimulee(201, {
      'reservationId': 'r-1',
      'note': 4,
      'noteChauffeur': 4.5,
    }),
    ('POST', '/reservations/r-1/signalement') => const ReponseSimulee(201, {
      'id': 'sg-1',
      'motif': 'COMPORTEMENT',
      'statut': 'OUVERT',
    }),
    ('GET', '/reservations') => ReponseSimulee(200, [
      reservationApi(etat: 'TERMINEE'),
      reservationApi(id: 'r-0', etat: 'EXPIREE'),
    ]),
    ('GET', '/reservations/r-1') => ReponseSimulee(
      200,
      reservationApi(
        etat: courante?['etat'] as String? ?? 'TERMINEE',
        transitions: [
          {
            'de': null,
            'vers': 'DEMANDEE',
            'acteur': 'CLIENT',
            'horodatage': '2026-12-13T10:00:00.000Z',
          },
          {
            'de': 'DEMANDEE',
            'vers': 'ACCEPTEE',
            'acteur': 'CHAUFFEUR',
            'horodatage': '2026-12-13T10:00:08.000Z',
          },
        ],
      ),
    ),
    _ => const ReponseSimulee(404),
  };

  setUp(() {
    courante = null;
    candidats = [candidatApi()];
    // 201 avec l'heure du serveur : 5 s se sont déjà écoulées depuis demandeeLe.
    reserver = (r) {
      courante = reservationApi();
      return ReponseSimulee(201, courante, {'date': 'Sun, 13 Dec 2026 10:00:05 GMT'});
    };
    descendre = (r) => ReponseSimulee(200, courante = reservationApi(etat: 'A_BORD'));
    app = AppClientSimulee(serveur);
    ReservationCouranteNotifier.maintenant = () => horloge;
  });

  tearDown(() => ReservationCouranteNotifier.maintenant = DateTime.now);

  /// Le « serveur socket » pousse une nouvelle version de la réservation.
  Future<void> pousserEtat(WidgetTester tester, String etat) async {
    courante = reservationApi(etat: etat);
    app.prise.pousser('reservation', courante);
    await tester.pumpAndSettle();
  }

  Future<void> rechercherHayRiad(WidgetTester tester) async {
    await tester.enterText(find.byKey(const Key('champ-destination')), 'hay');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Hay Riad').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bouton-voir-taxis')));
    await tester.pumpAndSettle();
  }

  testWidgets('recherche : départ nommé d’après l’arrêt proche, GPS lu une seule fois', (
    tester,
  ) async {
    app.position.position = const LatLng(33.9995, -6.8501); // ≈ 55 m de Station Agdal
    await app.demarrer(tester);
    expect(find.text('Où allez-vous ?'), findsOneWidget);
    expect(find.text('Près de Station Agdal'), findsOneWidget);
    expect(app.position.lectures, 1);
    expect(app.position.abonnes, 0, reason: 'ENF-12 : pas de suivi GPS hors réservation');
    expect(
      tester.widget<FilledButton>(find.byKey(const Key('bouton-voir-taxis'))).onPressed,
      isNull,
    );
  });

  testWidgets('GPS refusé : message clair et bouton Réessayer', (tester) async {
    app.position.erreur = const PositionIndisponible(RaisonSansPosition.permissionRefusee);
    await app.demarrer(tester);
    expect(find.text('L\'app a besoin de votre position pendant la recherche.'), findsOneWidget);
    app.position.erreur = null;
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();
    expect(app.position.lectures, 2);
    expect(find.text('Position GPS'), findsOneWidget);
  });

  testWidgets('taxis : ETA, note, places ; taxi non à jour grisé et non sélectionnable ; '
      'étiquette du trajet croisé seulement si l’API l’envoie (RM-09)', (tester) async {
    candidats = [
      candidatApi(),
      candidatApi(serviceId: 's-2', numero: '87', nonAJour: true, ageS: 34),
      candidatApi(serviceId: 's-3', numero: '205', trajetCroise: true, marcheArriveeM: 420),
    ];
    await app.demarrer(tester);
    await rechercherHayRiad(tester);

    expect(find.text('Taxi n° 142'), findsOneWidget);
    expect(find.text('Agdal → Hay Riad · note 4,6'), findsWidgets);
    expect(find.text('Position non à jour depuis 34 s'), findsOneWidget);
    expect(find.byKey(const Key('etiquette-ligne-croisee')), findsOneWidget);
    expect(find.text('Ligne croisée · descente à 420 m de votre destination'), findsOneWidget);
    expect(find.text('7 min à pied en tout'), findsOneWidget);
    expect(find.textContaining('7 DH par place'), findsOneWidget);
    expect(find.textContaining('La nuit : 8,50 DH'), findsOneWidget);
    final envoi = app.api.requetes.lastWhere((r) => r.path == '/recherches');
    expect((envoi.data as Map)['destination'], {'lon': -6.85, 'lat': 33.955});

    await tester.tap(find.text('Taxi n° 87'));
    await tester.pumpAndSettle();
    expect(find.text('Taxi n° 87'), findsOneWidget, reason: 'reste sur la liste');
  });

  testWidgets('EF-13 : tarif de jour et tarif de nuit de la ligne', (tester) async {
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    expect(
      find.text(
        'Agdal → Hay Riad · Tarif indicatif : 7 DH par place, payé en espèces à bord. '
        'La nuit : 8,50 DH par place.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('EF-13 : ligne sans tarif de nuit : seul le tarif de jour', (tester) async {
    final normal = app.api.serveur;
    final sansNuit = {...ligneApi, 'tarifDh': 6.5, 'tarifNuitDh': null};
    app.api.serveur = (r) => switch (r.path) {
      '/lignes' => ReponseSimulee(200, [sansNuit]),
      '/lignes/l-1' => ReponseSimulee(200, sansNuit),
      _ => normal(r),
    };
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    expect(
      find.text('Agdal → Hay Riad · Tarif indicatif : 6,50 DH par place, payé en espèces à bord.'),
      findsOneWidget,
    );
    expect(find.textContaining('La nuit'), findsNothing);
  });

  testWidgets('aucun taxi : message, sans erreur', (tester) async {
    candidats = [];
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    expect(find.text('Aucun taxi en route sur ce trajet pour l\'instant.'), findsOneWidget);
  });

  testWidgets('places : bornées par les places libres ; 409 → message et liste actualisée', (
    tester,
  ) async {
    candidats = [candidatApi(places: 2)];
    reserver = (_) => const ReponseSimulee(409, {'message': 'Plus que 1 place(s) libre(s)'});
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    await tester.tap(find.text('Taxi n° 142'));
    await tester.pumpAndSettle();

    // Le second appui est refusé : 2 places libres seulement.
    await tester.tap(find.byKey(const Key('places-plus')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('places-plus')), warnIfMissed: false);
    await tester.pump();
    expect(find.text('2'), findsWidgets);
    expect(tester.widget<IconButton>(find.byKey(const Key('places-plus'))).onPressed, isNull);
    final recherches = app.api.nombre('/recherches');
    await tester.tap(find.byKey(const Key('bouton-demander')));
    await tester.pumpAndSettle();
    expect(find.text('Plus que 1 place(s) libre(s)'), findsOneWidget);
    expect(find.text('Taxi n° 142'), findsOneWidget, reason: 'retour à la liste');
    expect(app.api.nombre('/recherches'), recherches + 1);
  });

  testWidgets('coupure réseau pendant la demande : même clé d’idempotence au nouvel envoi', (
    tester,
  ) async {
    var essais = 0;
    reserver = (r) {
      if (essais++ == 0) coupureReseau(r);
      courante = reservationApi();
      return ReponseSimulee(201, courante);
    };
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    await tester.tap(find.text('Taxi n° 142'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bouton-demander')));
    await tester.pumpAndSettle();
    expect(
      find.text('Serveur injoignable. Vérifiez votre connexion et réessayez.'),
      findsOneWidget,
    );
    await tester.tap(find.byKey(const Key('bouton-demander')));
    await tester.pumpAndSettle();

    final cles = app.api.requetes
        .where((r) => r.path == '/reservations' && r.method == 'POST')
        .map((r) => (r.data as Map)['cleIdempotence'])
        .toList();
    expect(cles, hasLength(2));
    expect(cles[0], cles[1]);
    expect(find.text('Demande envoyée'), findsOneWidget);
  });

  testWidgets('6-D : « taxi au point » reçu à la connexion, avant la lecture de la réservation', (
    tester,
  ) async {
    // Redémarrage de l'app : le serveur renvoie l'événement dès la connexion, alors que
    // GET /reservations/courante n'a pas encore répondu.
    await app.demarrer(tester);
    app.prise.pousser('taxi:au-point', {'reservationId': 'r-1'});
    await pousserEtat(tester, 'EN_APPROCHE');
    expect(find.text('Le taxi n° 142 est arrivé'), findsOneWidget);
  });

  testWidgets(
    '6-E : « taxi en déviation » reçu à la connexion, avant la lecture de la réservation',
    (tester) async {
      // Même cas que ci-dessus pour RM-16 : le bandeau doit être là dès que le suivi s'ouvre.
      await app.demarrer(tester);
      app.prise.pousser('taxi:deviation', {'serviceId': 's-1', 'reservationId': 'r-1'});
      await pousserEtat(tester, 'ACCEPTEE');
      expect(find.byKey(const Key('bandeau-deviation')), findsOneWidget);
    },
  );

  testWidgets('6-E : déviation d’un autre taxi reçue avant la réservation : ignorée', (
    tester,
  ) async {
    await app.demarrer(tester);
    // Autre réservation, puis bonne réservation mais autre taxi.
    app.prise.pousser('taxi:deviation', {'serviceId': 's-2', 'reservationId': 'r-9'});
    app.prise.pousser('taxi:deviation', {'serviceId': 's-2', 'reservationId': 'r-1'});
    await pousserEtat(tester, 'ACCEPTEE');
    expect(find.text('Le taxi n° 142 arrive'), findsOneWidget);
    expect(find.byKey(const Key('bandeau-deviation')), findsNothing);
  });

  testWidgets('6-E : un événement d’un autre taxi n’efface pas la déviation du bon taxi', (
    tester,
  ) async {
    await app.demarrer(tester);
    app.prise.pousser('taxi:deviation', {'serviceId': 's-1', 'reservationId': 'r-1'});
    app.prise.pousser('taxi:retour-ligne', {'serviceId': 's-2', 'reservationId': 'r-9'});
    app.prise.pousser('taxi:retour-ligne', {'serviceId': 's-2', 'reservationId': 'r-1'});
    await pousserEtat(tester, 'ACCEPTEE');
    expect(find.byKey(const Key('bandeau-deviation')), findsOneWidget);

    // Même règle une fois la réservation affichée.
    app.prise.pousser('taxi:retour-ligne', {'serviceId': 's-2', 'reservationId': 'r-1'});
    await pousserEtat(tester, 'EN_APPROCHE');
    expect(find.byKey(const Key('bandeau-deviation')), findsOneWidget);
  });

  testWidgets(
    '6-E : « retour sur la ligne » à la connexion, sans déviation vue : rien ne s’affiche',
    (tester) async {
      courante = reservationApi(etat: 'ACCEPTEE');
      await app.demarrer(tester);
      List<String?> textes() =>
          tester.widgetList<Text>(find.byType(Text)).map((w) => w.data).toList();
      final avant = textes();
      app.prise.pousser('taxi:retour-ligne', {'serviceId': 's-1', 'reservationId': 'r-1'});
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('bandeau-deviation')), findsNothing);
      expect(find.byType(SnackBar), findsNothing);
      expect(textes(), avant, reason: 'aucun texte ajouté à l’écran');
    },
  );

  testWidgets('6-E : déviation affichée, puis retour pendant une coupure : le bandeau disparaît', (
    tester,
  ) async {
    courante = reservationApi(etat: 'ACCEPTEE');
    await app.demarrer(tester);
    app.prise.pousser('taxi:deviation', {'serviceId': 's-1', 'reservationId': 'r-1'});
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('bandeau-deviation')), findsOneWidget);

    app.prise.emettre('disconnect', 'transport close');
    await tester.pump();
    app.prise.emettre('connect');
    app.prise.pousser('taxi:retour-ligne', {'serviceId': 's-1', 'reservationId': 'r-1'});
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('bandeau-deviation')), findsNothing);
    expect(find.byType(SnackBar), findsNothing);
  });

  testWidgets('EF-65 : immatriculation en grand de l’acceptation à la dépose, rappel au point', (
    tester,
  ) async {
    // Écran peu haut (432 × 640) : le bloc et la carte doivent tenir ensemble.
    tester.view.physicalSize = const Size(1080, 1600);
    tester.view.devicePixelRatio = 2.5;
    addTearDown(tester.view.reset);
    await app.demarrer(tester);
    Finder plaque() => find.descendant(
      of: find.byKey(const Key('identification-taxi')),
      matching: find.text('12345-A-1'),
    );
    const rappel = Key('rappel-immatriculation');

    await pousserEtat(tester, 'ACCEPTEE');
    expect(plaque(), findsOneWidget);
    expect(find.text('Taxi n° 142'), findsOneWidget);
    expect(tester.widget<Text>(plaque()).style!.fontSize, greaterThanOrEqualTo(28));
    expect(find.byKey(rappel), findsNothing);
    expect(tester.getSize(find.byType(FlutterMap)).height, greaterThan(200));

    await pousserEtat(tester, 'EN_APPROCHE');
    app.prise.pousser('taxi:au-point', {'reservationId': 'r-1'});
    await tester.pumpAndSettle();
    expect(plaque(), findsOneWidget);
    expect(find.text('Vérifiez l\'immatriculation avant de monter'), findsOneWidget);

    // À bord : le client garde l'immatriculation sous les yeux, sans le rappel.
    await pousserEtat(tester, 'A_BORD');
    expect(plaque(), findsOneWidget);
    expect(find.byKey(rappel), findsNothing);

    await pousserEtat(tester, 'TERMINEE');
    expect(find.text('12345-A-1'), findsNothing);
  });

  testWidgets('parcours complet : attente (compte à rebours sur l’heure du serveur), suivi '
      'avec ETA, à bord, « Je descends ici », fin, note et signalement', (tester) async {
    // Taille d'un téléphone (432 × 960) : l'écran de test par défaut est en paysage.
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.5;
    addTearDown(tester.view.reset);
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    await tester.tap(find.text('Taxi n° 142'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('places-plus')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('bouton-demander')));
    await tester.pumpAndSettle();

    // D2 : expireLe − Date du serveur = 25 s (et non 30).
    expect(find.text('Demande envoyée'), findsOneWidget);
    expect(find.text('25 s'), findsOneWidget);
    final envoi = app.api.requetes.lastWhere((r) => r.path == '/reservations');
    expect((envoi.data as Map)['nbPlaces'], 2);
    expect((envoi.data as Map)['serviceId'], 's-1');

    await pousserEtat(tester, 'ACCEPTEE');
    expect(find.text('Le taxi n° 142 arrive'), findsOneWidget);
    expect(app.position.abonnes, 1, reason: 'suivi GPS pendant la réservation active');

    // D4 : taxi à 1 500 m du point (abscisse 1000 − (−500)) à 36 km/h → 150 s → ~3 min.
    app.prise.pousser('taxi:position', {
      'serviceId': 's-1',
      'lat': 34.0,
      'lon': -6.85,
      'vitesse': 36,
      'horodatage': 0,
      'recuLe': 0,
      'abscisse': -500,
      'etatPosition': 'OK',
    });
    await tester.pumpAndSettle();
    expect(find.text('Le taxi n° 142 arrive dans ~3 min'), findsOneWidget);
    expect(find.byKey(const Key('marqueur-taxi')), findsOneWidget);
    // Une position d'un autre taxi est ignorée.
    app.prise.pousser('taxi:position', {
      'serviceId': 's-9',
      'lat': 34.0,
      'lon': -6.85,
      'vitesse': 36,
      'horodatage': 0,
      'recuLe': 0,
      'abscisse': 900,
      'etatPosition': 'OK',
    });
    await tester.pumpAndSettle();
    expect(find.text('Le taxi n° 142 arrive dans ~3 min'), findsOneWidget);

    app.prise.pousser('taxi:au-point', {'reservationId': 'r-1'});
    await tester.pumpAndSettle();
    expect(find.text('Le taxi n° 142 est arrivé'), findsOneWidget);

    await pousserEtat(tester, 'A_BORD');
    expect(find.text('À bord du taxi n° 142'), findsOneWidget);
    expect(find.byKey(const Key('bouton-annuler')), findsNothing);

    // A5 : 409 → message, rappel du repli chauffeur et « Réessayer ».
    descendre = (_) =>
        const ReponseSimulee(409, {'message': 'Position du taxi non à jour, réessayez'});
    await tester.tap(find.byKey(const Key('bouton-descendre')));
    await tester.pumpAndSettle();
    expect(find.textContaining('Position du taxi non à jour, réessayez'), findsOneWidget);
    expect(find.textContaining('Le chauffeur peut aussi confirmer la dépose'), findsOneWidget);
    descendre = (_) => ReponseSimulee(200, courante = reservationApi(etat: 'A_BORD'));
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();
    expect(app.api.nombre('/reservations/r-1/point-depose'), 2);
    expect(find.textContaining('Arrêt demandé'), findsOneWidget);

    await pousserEtat(tester, 'TERMINEE');
    expect(find.text('Vous êtes arrivé'), findsOneWidget);
    expect(app.position.abonnes, 1);

    await tester.tap(find.byKey(const Key('etoile-4')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('bouton-envoyer-note')));
    await tester.pumpAndSettle();
    expect(find.text('Votre note : 4/5. Merci.'), findsOneWidget);
    final note = app.api.requetes.lastWhere((r) => r.path.endsWith('/evaluation'));
    expect(note.data, {'note': 4});

    await tester.tap(find.byKey(const Key('bouton-signaler')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('motif-COMPORTEMENT')));
    await tester.pumpAndSettle();
    expect(find.text('Signalement envoyé au support.'), findsOneWidget);

    courante = null;
    await tester.tap(find.byKey(const Key('bouton-retour-accueil')));
    await tester.pumpAndSettle();
    expect(find.text('Où allez-vous ?'), findsOneWidget);
  });

  testWidgets('RM-23 : prix dû affiché à bord et à la fin, tel que l’API le renvoie', (
    tester,
  ) async {
    final prix = find.byKey(const Key('prix-a-payer'));
    // 17,5 DH pour 2 places à 7 DH : l'app affiche ce montant sans le recalculer.
    Future<void> pousser(String etat, num du) async {
      app.prise.pousser('reservation', courante = reservationApi(etat: etat, montantDuDh: du));
      await tester.pumpAndSettle();
    }

    courante = reservationApi(etat: 'ACCEPTEE');
    await app.demarrer(tester);
    expect(find.byKey(const Key('titre-suivi')), findsOneWidget);
    expect(prix, findsNothing);
    await pousser('EN_APPROCHE', 0);
    expect(prix, findsNothing);

    await pousser('A_BORD', 17.5);
    expect(tester.widget<Text>(prix).data, 'Prix à payer au chauffeur : 17,50 DH');

    await pousser('TERMINEE', 17.5);
    expect(find.text('Vous êtes arrivé'), findsOneWidget);
    expect(tester.widget<Text>(prix).data, 'Prix à payer au chauffeur : 17,50 DH');

    // La note ne fait pas disparaître le prix.
    await tester.tap(find.byKey(const Key('etoile-4')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('bouton-envoyer-note')));
    await tester.pumpAndSettle();
    expect(find.text('Votre note : 4/5. Merci.'), findsOneWidget);
    expect(prix, findsOneWidget);
  });

  testWidgets('RM-23 : montant absent de la réponse : aucun prix affiché', (tester) async {
    courante = reservationApi(etat: 'A_BORD')..remove('montantDuDh');
    await app.demarrer(tester);
    expect(find.text('À bord du taxi n° 142'), findsOneWidget);
    expect(find.byKey(const Key('prix-a-payer')), findsNothing);
  });

  testWidgets('demande refusée : message et retour à la liste actualisée', (tester) async {
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    await tester.tap(find.text('Taxi n° 142'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bouton-demander')));
    await tester.pumpAndSettle();
    final recherches = app.api.nombre('/recherches');

    await pousserEtat(tester, 'REFUSEE');
    expect(
      find.text('Le chauffeur a refusé la demande. Choisissez un autre taxi.'),
      findsOneWidget,
    );
    expect(find.text('Taxi n° 142'), findsOneWidget);
    expect(app.api.nombre('/recherches'), recherches + 1);
  });

  testWidgets('compte à rebours à zéro : l’écran attend l’EXPIREE du serveur', (tester) async {
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    await tester.tap(find.text('Taxi n° 142'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bouton-demander')));
    await tester.pumpAndSettle();
    ReservationCouranteNotifier.maintenant = () => horloge.add(const Duration(seconds: 40));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('0 s'), findsOneWidget);
    expect(find.text('Demande envoyée'), findsOneWidget);

    await pousserEtat(tester, 'EXPIREE');
    expect(
      find.text('Sans réponse, la demande a expiré. Choisissez un autre taxi.'),
      findsOneWidget,
    );
  });

  testWidgets('durée de blocage lue sur le serveur (EF-29 : expiration réglée à 60 s)', (
    tester,
  ) async {
    reserver = (r) {
      courante = reservationApi(expireLe: '2026-12-13T10:01:00.000Z');
      return ReponseSimulee(201, courante, {'date': 'Sun, 13 Dec 2026 10:00:05 GMT'});
    };
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    await tester.tap(find.text('Taxi n° 142'));
    await tester.pumpAndSettle();
    // L'écran de réservation ne donne aucune durée en dur : elle n'est connue qu'à la réponse.
    expect(find.textContaining('30 s'), findsNothing);
    await tester.tap(find.byKey(const Key('bouton-demander')));
    await tester.pumpAndSettle();
    // expireLe − Date du serveur = 55 s, et non 30 − 5.
    expect(find.text('55 s'), findsOneWidget);
    ReservationCouranteNotifier.maintenant = () => horloge.add(const Duration(seconds: 25));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('30 s'), findsOneWidget);
  });

  testWidgets('annulation pendant l’attente, après confirmation', (tester) async {
    await app.demarrer(tester);
    await rechercherHayRiad(tester);
    await tester.tap(find.text('Taxi n° 142'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bouton-demander')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bouton-annuler')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('confirmer-annulation')));
    await tester.pumpAndSettle();
    expect(app.api.nombre('/reservations/r-1/annuler'), 1);
    expect(find.text('Réservation annulée.'), findsOneWidget);
    expect(find.text('Où allez-vous ?'), findsOneWidget);
  });

  testWidgets('redémarrage avec une réservation en cours : l’app rouvre le suivi', (tester) async {
    courante = reservationApi(etat: 'EN_APPROCHE');
    await app.demarrer(tester);
    expect(find.text('Le taxi n° 142 arrive'), findsOneWidget);
  });

  testWidgets(
    '6-C : bandeau de déviation (RM-16), puis fin à pied après un trajet croisé (RM-09)',
    (tester) async {
      // Destination proche du centre de la carte (prise en charge) : flutter_map
      // n'insère pas les marqueurs hors de la vue, le test doit pouvoir le trouver.
      const destination = {'lon': -6.846, 'lat': 33.9905};
      courante = reservationApi(
        etat: 'ACCEPTEE',
        destinationClient: destination,
        marcheArriveeM: 420,
      );
      await app.demarrer(tester);
      expect(find.text('Le taxi n° 142 arrive'), findsOneWidget);
      expect(find.byKey(const Key('bandeau-deviation')), findsNothing);
      // Le drapeau de la destination est au point choisi, pas sur le tracé.
      expect(find.byKey(const Key('marqueur-destination')), findsOneWidget);

      // Événement d'une autre réservation : ignoré.
      app.prise.pousser('taxi:deviation', {'serviceId': 's-1', 'reservationId': 'r-9'});
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('bandeau-deviation')), findsNothing);
      app.prise.pousser('taxi:deviation', {'serviceId': 's-1', 'reservationId': 'r-1'});
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('bandeau-deviation')), findsOneWidget);
      expect(find.byKey(const Key('bouton-annuler')), findsOneWidget);
      app.prise.pousser('taxi:retour-ligne', {'serviceId': 's-1', 'reservationId': 'r-1'});
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('bandeau-deviation')), findsNothing);

      courante = reservationApi(
        etat: 'TERMINEE',
        destinationClient: destination,
        marcheArriveeM: 420,
      );
      app.prise.pousser('reservation', courante);
      await tester.pumpAndSettle();
      expect(find.text('Vous êtes arrivé'), findsOneWidget);
      expect(
        find.text("Il vous reste environ 420 m à pied jusqu'à votre destination."),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'RM-18 : taxi perdu, un message à 20 s et un second à 60 s, effacés par une position',
    (tester) async {
      const a20s = 'Position du taxi momentanément indisponible.';
      const a60s =
          'Aucune nouvelle du taxi depuis 1 minute. '
          'Sans position, la réservation sera annulée automatiquement.';
      void verifier(Matcher premier, Matcher second) {
        expect(find.text(a20s), premier);
        expect(find.text(a60s), second);
      }

      Future<void> pousser(String evenement, Map<String, Object?> donnees) async {
        app.prise.pousser(evenement, donnees);
        await tester.pumpAndSettle();
      }

      courante = reservationApi(etat: 'ACCEPTEE');
      await app.demarrer(tester);
      verifier(findsNothing, findsNothing);
      await pousser('taxi:non-a-jour', {'serviceId': 's-1', 'depuisS': 20});
      verifier(findsOneWidget, findsNothing);
      await pousser('taxi:position-indisponible', {'serviceId': 's-2', 'depuisS': 60});
      verifier(findsOneWidget, findsNothing); // autre taxi

      await pousser('taxi:position-indisponible', {'serviceId': 's-1', 'depuisS': 60});
      verifier(findsOneWidget, findsOneWidget);
      await pousserEtat(tester, 'EN_APPROCHE'); // nouvelle version de la même réservation
      verifier(findsOneWidget, findsOneWidget);

      await pousser('taxi:position', {
        'serviceId': 's-1',
        'lat': 33.995,
        'lon': -6.85,
        'vitesse': 30,
        'abscisse': 500,
        'recuLe': horloge.millisecondsSinceEpoch,
      });
      verifier(findsNothing, findsNothing);

      // À bord, le système n'annule plus : aucun des deux messages.
      await pousser('taxi:position-indisponible', {'serviceId': 's-1', 'depuisS': 60});
      verifier(findsOneWidget, findsOneWidget);
      await pousserEtat(tester, 'A_BORD');
      verifier(findsNothing, findsNothing);
    },
  );

  testWidgets('reconnexion du temps réel : la réservation est relue (événements perdus)', (
    tester,
  ) async {
    courante = reservationApi(etat: 'ACCEPTEE');
    await app.demarrer(tester);
    final lectures = app.api.nombre('/reservations/courante');
    expect(app.container.read(reservationCouranteProvider).reservation!.etat.api, 'ACCEPTEE');

    // Coupure : le chauffeur passe EN_APPROCHE pendant qu'on est hors ligne.
    app.prise.emettre('disconnect', 'transport close');
    await tester.pump();
    courante = reservationApi(etat: 'EN_APPROCHE');
    app.prise.emettre('connect');
    await tester.pumpAndSettle();
    expect(app.api.nombre('/reservations/courante'), lectures + 1);
    expect(
      app.container.read(reservationCouranteProvider).reservation!.etat,
      EtatReservation.enApproche,
    );
    expect(app.container.read(etatTempsReelProvider), EtatTempsReel.connecte);
  });

  testWidgets('course terminée pendant une coupure : le détail donne l’état final', (tester) async {
    courante = reservationApi(etat: 'A_BORD');
    await app.demarrer(tester);
    app.prise.emettre('disconnect', 'transport close');
    await tester.pump();
    courante = null; // plus de réservation active
    app.prise.emettre('connect');
    await tester.pumpAndSettle();
    expect(find.text('Vous êtes arrivé'), findsOneWidget);
  });

  testWidgets('EF-62 : historique puis détail en échec : « Réessayer », puis contenu', (
    tester,
  ) async {
    app.reprise = null;
    await app.demarrer(tester);
    await verifierReessayer(
      tester,
      app.api,
      ouvrir: find.byKey(const Key('bouton-historique')),
      contenu: find.byKey(const Key('historique-r-1')),
    );
    await verifierReessayer(
      tester,
      app.api,
      ouvrir: find.byKey(const Key('historique-r-1')),
      contenu: find.text('Étapes'),
    );
  });

  testWidgets('historique : liste, détail avec étapes, note possible', (tester) async {
    await app.demarrer(tester);
    await tester.tap(find.byKey(const Key('bouton-historique')));
    await tester.pumpAndSettle();
    expect(find.text('Terminée'), findsOneWidget);
    expect(find.text('Expirée'), findsOneWidget);
    await tester.tap(find.byKey(const Key('historique-r-1')));
    await tester.pumpAndSettle();
    expect(find.text('Étapes'), findsOneWidget);
    expect(find.text('chauffeur'), findsOneWidget);
    expect(find.byKey(const Key('bouton-envoyer-note')), findsOneWidget);
    expect(find.byKey(const Key('bouton-signaler')), findsOneWidget);
  });
}
