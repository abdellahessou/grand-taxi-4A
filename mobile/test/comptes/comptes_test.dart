import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/app/app.dart';
import 'package:grand_taxi/app/dependances.dart';
import 'package:grand_taxi/auth/regles_mot_de_passe.dart';
import 'package:grand_taxi/auth/stockage_jetons.dart';
import 'package:grand_taxi/chauffeur/appareil.dart';
import 'package:grand_taxi/client/page_confidentialite.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/l10n/app_localizations.dart';
import 'package:grand_taxi/modeles/utilisateur.dart';
import 'package:grand_taxi/notifications/enregistrement_push.dart';
import 'package:grand_taxi/notifications/service_push.dart';
import 'package:grand_taxi/position/service_position.dart';
import 'package:grand_taxi/reseau/client_api.dart';
import 'package:grand_taxi/reseau/gestionnaire_jetons.dart';
import 'package:grand_taxi/temps_reel/temps_reel_providers.dart';
import 'package:material_ui/material_ui.dart';

import '../modeles/modeles_test.dart' show detailApi;
import '../support/app_client.dart' show AppareilAccorde;
import '../support/doublures.dart';

/// Partie 6-A : mot de passe temporaire (RM-20, D4 a), inscription (EF-49, EF-60), profil et
/// suppression du compte client (EF-55, D7 a), profil et historique du chauffeur (EF-56 à
/// EF-58, D8 a).
Duration? _sansReprise(int essai, Object erreur) => null;

void main() {
  group('règles du mot de passe (D9 a)', () {
    test('mêmes règles que l’API', () {
      expect(regleNonRespectee('abcdefgh', '+212612345678'), isNull);
      expect(regleNonRespectee('abcdefg', '+212612345678'), RegleMotDePasse.tropCourt);
      expect(regleNonRespectee('a' * 129, '+212612345678'), RegleMotDePasse.tropLong);
      for (final m in ['0612345678', '612345678', '+212612345678', '06 12 34 56 78']) {
        expect(regleNonRespectee(m, '+212612345678'), RegleMotDePasse.egalTelephone, reason: m);
      }
      // Téléphone saisi dans le formulaire d'inscription, au format local.
      expect(regleNonRespectee('0612345678', '06 12 34 56 78'), RegleMotDePasse.egalTelephone);
    });
  });

  late ApiSimulee api;
  late StockageMemoire stockage;
  late FabriqueSimulee fabrique;
  Map<String, Object?>? reponseConnexion;

  const profilChauffeur = {
    'id': 'u-1',
    'role': 'CHAUFFEUR',
    'telephone': '+212610000002',
    'prenom': 'Hassan',
    'nom': 'Alami',
    'creeLe': '2026-12-01T10:00:00.000Z',
    'nombreCourses': 12,
    'chauffeur': {
      'noteMoyenne': 4.5,
      'permisFin': '2029-06-30',
      'vehicule': {
        'numeroTaxi': '142',
        'immatriculation': '12345-A-1',
        'agrementFin': '2030-12-31',
      },
    },
  };

  Map<String, Object?> servicePasse(String id, int courses) => {
    'id': id,
    'debut': '2026-12-18T07:00:00.000Z',
    'fin': '2026-12-18T09:05:00.000Z',
    'dureeS': 7500,
    'ligne': {'id': 'l-1', 'nom': 'Agdal → Hay Riad', 'sens': 'ALLER'},
    'numeroTaxi': '142',
    'courses': courses,
    'places': courses * 2,
  };

  const etatsApi = [
    'DEMANDEE',
    'ACCEPTEE',
    'EN_APPROCHE',
    'A_BORD',
    'TERMINEE',
    'REFUSEE',
    'ANNULEE',
    'EXPIREE',
    'NON_PRESENTE',
  ];

  ReponseSimulee serveur(RequestOptions r) => switch ((r.method, r.path)) {
    ('POST', '/auth/connexion') => ReponseSimulee(200, reponseConnexion),
    ('POST', '/auth/inscription') => ReponseSimulee(201, corpsConnexion()),
    ('POST', '/auth/deconnexion') => const ReponseSimulee(204),
    ('PATCH', '/moi/mot-de-passe') =>
      (r.data as Map)['ancien'] == 'Temp123abc'
          ? const ReponseSimulee(200, {
              'jetons': {'acces': 'acces-2', 'refresh': 'refresh-2', 'accesExpireDansS': 900},
            })
          : const ReponseSimulee(401, {'message': 'Mot de passe actuel incorrect'}),
    ('DELETE', '/moi') =>
      (r.data as Map)['motDePasse'] == 'mon-mot-de-passe'
          ? const ReponseSimulee(204)
          : const ReponseSimulee(401, {'message': 'Mot de passe incorrect'}),
    ('GET', '/moi') when r.headers['Authorization'] != null => ReponseSimulee(
      200,
      reponseConnexion?['utilisateur'] is Map &&
              (reponseConnexion!['utilisateur'] as Map)['role'] == 'CLIENT'
          ? {
              'id': 'u-1',
              'role': 'CLIENT',
              'telephone': '+212610000001',
              'prenom': 'Salma',
              'nom': null,
              'creeLe': '2026-12-01T10:00:00.000Z',
              'nombreCourses': 3,
            }
          : profilChauffeur,
    ),
    ('GET', '/services') =>
      r.queryParameters['page'] == 1
          ? ReponseSimulee(200, {
              'elements': [servicePasse('s-2', 0)],
              'page': 1,
              'taille': 20,
              'total': 2,
            })
          : ReponseSimulee(200, {
              'elements': [servicePasse('s-1', 3)],
              'page': 2,
              'taille': 20,
              'total': 2,
            }),
    ('GET', '/services/s-2') => ReponseSimulee(200, {
      ...servicePasse('s-2', 0),
      'reservations': [
        // Les neuf valeurs de l'énumération etat_reservation de l'API.
        for (final etat in etatsApi)
          {
            'id': 'r-$etat',
            'demandeeLe': '2026-12-18T08:00:00.000Z',
            'nbPlaces': 1,
            'etat': etat,
            'motifAnnulation': null,
            'trajetCroise': false,
            'termineeLe': null,
          },
      ],
    }),
    ('GET', '/services/s-1') => ReponseSimulee(200, {
      ...servicePasse('s-1', 3),
      'reservations': [
        {
          'id': 'r-1',
          'demandeeLe': '2026-12-18T07:10:00.000Z',
          'nbPlaces': 2,
          'etat': 'TERMINEE',
          'motifAnnulation': null,
          'trajetCroise': false,
          'termineeLe': '2026-12-18T07:30:00.000Z',
        },
      ],
    }),
    ('GET', '/services/vehicules') => const ReponseSimulee(200, [
      {'id': 'v-1', 'immatriculation': '12345-A-1', 'numeroTaxi': '142', 'capacite': 6},
    ]),
    ('GET', '/services/courant') => const ReponseSimulee(404, {'message': 'Aucun service'}),
    ('GET', '/reservations/courante') => const ReponseSimulee(404, {'message': 'Aucune'}),
    ('GET', '/lignes') => const ReponseSimulee(200, [detailApi]),
    ('GET', '/lignes/l-1') => const ReponseSimulee(200, detailApi),
    _ => const ReponseSimulee(404),
  };

  setUp(() {
    api = ApiSimulee(serveur);
    stockage = StockageMemoire();
    fabrique = FabriqueSimulee();
    reponseConnexion = corpsConnexion(role: 'CHAUFFEUR');
  });

  /// [reprise] : reprise automatique de Riverpod, coupée par défaut ; null : celle de la vraie app.
  Future<ProviderContainer> demarrer(
    WidgetTester tester,
    Saveur saveur, {
    Duration? Function(int, Object)? reprise = _sansReprise,
  }) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.5;
    addTearDown(tester.view.reset);
    final jetons = GestionnaireJetons(
      stockage: stockage,
      dioSansJeton: Dio(optionsDeBase('http://api.test'))..httpClientAdapter = api,
    );
    final container = ProviderContainer(
      overrides: [
        saveurProvider.overrideWithValue(saveur),
        stockageJetonsProvider.overrideWithValue(stockage),
        gestionnaireJetonsProvider.overrideWithValue(jetons),
        dioProvider.overrideWithValue(creerDio('http://api.test', jetons)..httpClientAdapter = api),
        fabriquePriseSocketProvider.overrideWithValue(fabrique.call),
        tuilesActiveesProvider.overrideWithValue(false),
        servicePositionProvider.overrideWithValue(PositionSimulee()),
        servicePushProvider.overrideWithValue(const AucunPush()),
        appareilProvider.overrideWithValue(const AppareilAccorde()),
      ],
      retry: reprise,
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const GrandTaxiApp()),
    );
    await tester.pumpAndSettle();
    return container;
  }

  Future<void> seConnecter(WidgetTester tester) async {
    await tester.enterText(find.byKey(const Key('champ-telephone')), '0610000002');
    await tester.enterText(find.byKey(const Key('champ-mot-de-passe')), 'Temp123abc');
    await tester.tap(find.byKey(const Key('bouton-connexion')));
    await tester.pumpAndSettle();
  }

  Future<void> changerMotDePasse(WidgetTester tester, String ancien, String nouveau) async {
    await tester.enterText(find.byKey(const Key('champ-ancien-mdp')), ancien);
    await tester.enterText(find.byKey(const Key('champ-nouveau-mdp')), nouveau);
    await tester.enterText(find.byKey(const Key('champ-confirmation-mdp')), nouveau);
    await tester.tap(find.byKey(const Key('bouton-changer-mdp')));
    await tester.pumpAndSettle();
  }

  group('mot de passe temporaire (RM-20, D4 a)', () {
    testWidgets('seul l’écran de changement s’ouvre, puis l’app démarre normalement', (
      tester,
    ) async {
      reponseConnexion = {...corpsConnexion(role: 'CHAUFFEUR'), 'doitChangerMotDePasse': true};
      await demarrer(tester, Saveur.chauffeur);
      await seConnecter(tester);
      expect(find.byKey(const Key('mdp-obligatoire')), findsOneWidget);
      expect(stockage.session!.utilisateur.motDePasseTemporaire, isTrue);
      // Rien d'autre n'est demandé au serveur tant que le mot de passe n'est pas changé.
      expect(api.nombre('/services/courant'), 0);
      expect(fabrique.derniere, isNull);

      // Règles D9 a vérifiées dans l'app : égal au téléphone, puis identique à l'ancien.
      await changerMotDePasse(tester, 'Temp123abc', '0610000001');
      expect(
        find.text('Le mot de passe ne doit pas être votre numéro de téléphone.'),
        findsOneWidget,
      );
      await changerMotDePasse(tester, 'Temp123abc', 'Temp123abc');
      expect(find.text('Choisissez un mot de passe différent de l\'actuel.'), findsOneWidget);
      expect(api.nombre('/moi/mot-de-passe'), 0);

      await changerMotDePasse(tester, 'Temp123abc', 'mon-nouveau-mdp');
      expect(api.nombre('/moi/mot-de-passe'), 1);
      expect(find.text('Démarrer le service'), findsOneWidget);
      expect(stockage.session!.jetons.acces, 'acces-2');
      expect(stockage.session!.utilisateur.motDePasseTemporaire, isFalse);
      expect(fabrique.derniere!.jetonsPresentes, ['acces-2']);
    });

    testWidgets('relancée avant le changement, l’app rouvre l’écran de changement', (tester) async {
      stockage.session = const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(
          id: 'u-1',
          telephone: '+212610000002',
          role: 'CHAUFFEUR',
          motDePasseTemporaire: true,
        ),
      );
      await demarrer(tester, Saveur.chauffeur);
      expect(find.byKey(const Key('mdp-obligatoire')), findsOneWidget);
      // On peut aussi se déconnecter depuis cet écran.
      await tester.tap(find.byKey(const Key('bouton-deconnexion')));
      await tester.pumpAndSettle();
      expect(find.text('Connexion'), findsOneWidget);
    });

    testWidgets('mauvais mot de passe temporaire : message de l’API', (tester) async {
      reponseConnexion = {...corpsConnexion(role: 'CHAUFFEUR'), 'doitChangerMotDePasse': true};
      await demarrer(tester, Saveur.chauffeur);
      await seConnecter(tester);
      await changerMotDePasse(tester, 'pas-le-bon', 'mon-nouveau-mdp');
      expect(find.text('Mot de passe actuel incorrect'), findsOneWidget);
      expect(find.byKey(const Key('mdp-obligatoire')), findsOneWidget);
    });
  });

  group('chauffeur : profil et historique hors service (EF-56 à EF-58, D8 a)', () {
    testWidgets('profil en lecture seule, puis historique paginé et détail', (tester) async {
      stockage.session = const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(id: 'u-1', telephone: '+212610000002', role: 'CHAUFFEUR'),
      );
      await demarrer(tester, Saveur.chauffeur);
      expect(find.byKey(const Key('aide-chauffeur')), findsNothing);
      await tester.tap(find.byKey(const Key('bouton-profil')));
      await tester.pumpAndSettle();
      expect(find.text('Hassan Alami'), findsOneWidget);
      expect(find.text('4.5'), findsOneWidget);
      expect(find.text('30/06/2029'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);

      await tester.tap(find.byKey(const Key('bouton-historique')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('service-s-2')), findsOneWidget);
      expect(find.text('aucune course'), findsOneWidget);
      await tester.tap(find.byKey(const Key('bouton-plus')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('bouton-plus')), findsNothing);
      await tester.tap(find.byKey(const Key('service-s-1')));
      await tester.pumpAndSettle();
      expect(find.text('Détail du service'), findsOneWidget);
      expect(find.byKey(const Key('reservation-r-1')), findsOneWidget);
      expect(find.text('Terminée'), findsOneWidget);
    });

    testWidgets('EF-62 : profil, historique et détail en échec : « Réessayer », puis contenu', (
      tester,
    ) async {
      stockage.session = const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(id: 'u-1', telephone: '+212610000002', role: 'CHAUFFEUR'),
      );
      await demarrer(tester, Saveur.chauffeur, reprise: null);
      await verifierReessayer(
        tester,
        api,
        ouvrir: find.byKey(const Key('bouton-profil')),
        contenu: find.text('Hassan Alami'),
        hauteurMin: 72, // ENF-09
      );
      await verifierReessayer(
        tester,
        api,
        ouvrir: find.byKey(const Key('bouton-historique')),
        contenu: find.byKey(const Key('service-s-2')),
        hauteurMin: 72,
      );
      await tester.tap(find.byKey(const Key('bouton-plus')));
      await tester.pumpAndSettle();
      await verifierReessayer(
        tester,
        api,
        ouvrir: find.byKey(const Key('service-s-1')),
        contenu: find.byKey(const Key('reservation-r-1')),
        hauteurMin: 72,
      );
    });

    testWidgets('détail d’un service : un libellé pour chaque état, aucun code brut', (
      tester,
    ) async {
      stockage.session = const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(id: 'u-1', telephone: '+212610000002', role: 'CHAUFFEUR'),
      );
      await demarrer(tester, Saveur.chauffeur);
      await tester.tap(find.byKey(const Key('bouton-profil')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('bouton-historique')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('service-s-2')));
      await tester.pumpAndSettle();
      final absent = find.byKey(const Key('reservation-r-NON_PRESENTE'));
      await tester.scrollUntilVisible(absent, 200);
      expect(find.descendant(of: absent, matching: find.text('Client absent')), findsOneWidget);
      for (final etat in etatsApi) {
        expect(find.text(etat), findsNothing);
      }
    });

    testWidgets('l’écran de connexion du chauffeur n’offre pas d’inscription (RM-19)', (
      tester,
    ) async {
      await demarrer(tester, Saveur.chauffeur);
      expect(find.byKey(const Key('aide-chauffeur')), findsOneWidget);
      expect(find.byKey(const Key('lien-inscription')), findsNothing);
    });
  });

  /// 6-E : rien n'applique ces durées (HR-15), la page ne doit donc pas les promettre. Les textes
  /// sont lus à la source : une liste ne construit que ce qui est à l'écran.
  void verifierSansDuree(WidgetTester tester) {
    final t = AppLocalizations.of(tester.element(find.byType(PageConfidentialite)));
    for (final texte in [t.confConservationTexte, t.confChConservationTexte]) {
      expect(texte, isNot(contains('24 mois')));
      expect(texte, isNot(contains('30 jours')));
      expect(texte, contains('Aucune suppression automatique n\'est programmée.'));
    }
  }

  group('chauffeur : confidentialité (6-E, EF-60)', () {
    /// Parcourt la page jusqu'en bas et vérifie qu'elle est celle du chauffeur.
    Future<void> verifierPageChauffeur(WidgetTester tester) async {
      final liste = find.byType(Scrollable).last;
      for (final texte in [
        'Seulement pendant un service.',
        'Les clients qui cherchent un trajet sur votre ligne',
        'L\'administrateur voit sur une carte la position des taxis en service',
        'Vos déplacements ne sont pas enregistrés dans la base de données',
        'Aucune suppression automatique n\'est programmée',
        'Vous ne pouvez pas supprimer votre compte vous-même dans l\'app',
        'Version du 23/12/2026 (2)',
      ]) {
        await tester.scrollUntilVisible(find.textContaining(texte), 150, scrollable: liste);
        expect(find.textContaining(texte), findsOneWidget, reason: texte);
      }
      verifierSansDuree(tester);
      // Texte du client : il n'a rien à faire ici.
      expect(find.textContaining('supprimer votre compte depuis votre profil'), findsNothing);
    }

    testWidgets('lisible sans compte, depuis l’écran de connexion', (tester) async {
      await demarrer(tester, Saveur.chauffeur);
      await tester.tap(find.byKey(const Key('lien-confidentialite')));
      await tester.pumpAndSettle();
      await verifierPageChauffeur(tester);
    });

    testWidgets('lisible depuis le profil, hors service', (tester) async {
      stockage.session = const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(id: 'u-1', telephone: '+212610000002', role: 'CHAUFFEUR'),
      );
      await demarrer(tester, Saveur.chauffeur);
      await tester.tap(find.byKey(const Key('bouton-profil')));
      await tester.pumpAndSettle();
      final bouton = find.byKey(const Key('bouton-confidentialite'));
      await tester.scrollUntilVisible(bouton, 150, scrollable: find.byType(Scrollable).last);
      await tester.tap(bouton);
      await tester.pumpAndSettle();
      await verifierPageChauffeur(tester);
    });
  });

  group('client : inscription, profil, suppression (EF-49, EF-55, EF-60, D7 a)', () {
    testWidgets('inscription avec prénom et consentement obligatoires', (tester) async {
      await demarrer(tester, Saveur.client);
      await tester.tap(find.byKey(const Key('lien-inscription')));
      await tester.pumpAndSettle();
      // La page de confidentialité se lit sans compte.
      await tester.tap(find.byKey(const Key('lien-confidentialite')));
      await tester.pumpAndSettle();
      expect(find.text('Données gardées'), findsOneWidget);
      Navigator.of(tester.element(find.text('Données gardées'))).pop();
      await tester.pumpAndSettle();

      await tester.enterText(find.byKey(const Key('champ-telephone')), '0610000001');
      await tester.enterText(find.byKey(const Key('champ-mot-de-passe')), 'mon-mot-de-passe');
      await tester.enterText(find.byKey(const Key('champ-confirmation-mdp')), 'mon-mot-de-passe');
      await tester.tap(find.byKey(const Key('bouton-inscription')));
      await tester.pumpAndSettle();
      expect(find.text('Saisissez votre prénom'), findsOneWidget);
      expect(find.text('Cochez cette case pour créer votre compte.'), findsOneWidget);
      expect(api.nombre('/auth/inscription'), 0);

      await tester.enterText(find.byKey(const Key('champ-prenom')), ' Salma ');
      await tester.tap(find.byKey(const Key('case-consentement')));
      await tester.tap(find.byKey(const Key('bouton-inscription')));
      await tester.pumpAndSettle();
      final envoi = api.requetes.firstWhere((r) => r.path == '/auth/inscription');
      expect(envoi.data, {
        'telephone': '0610000001',
        'motDePasse': 'mon-mot-de-passe',
        'prenom': 'Salma',
        'consentement': true,
      });
      expect(find.text('Où allez-vous ?'), findsOneWidget);
    });

    testWidgets('confidentialité : la carte de l’administrateur est annoncée (RM-25)', (
      tester,
    ) async {
      await demarrer(tester, Saveur.client);
      await tester.tap(find.byKey(const Key('lien-inscription')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('lien-confidentialite')));
      await tester.pumpAndSettle();
      expect(
        find.textContaining(
          'Votre point de départ et votre destination sont gardés avec la réservation.',
        ),
        findsOneWidget,
      );
      expect(find.textContaining('mais pas vos points exacts de départ'), findsOneWidget);
      final liste = find.byType(Scrollable).last;
      await tester.scrollUntilVisible(
        find.text("Ce que voit l'administration"),
        200,
        scrollable: liste,
      );
      expect(
        find.textContaining('voit sur une carte la position des taxis en service'),
        findsOneWidget,
      );
      expect(find.textContaining('Le support n\'y a pas accès.'), findsOneWidget);
      expect(find.textContaining('Seulement pendant un service.'), findsNothing);
      await tester.scrollUntilVisible(
        find.textContaining('restent enregistrés sans votre nom ni votre numéro'),
        200,
        scrollable: liste,
      );
      verifierSansDuree(tester);
      await tester.scrollUntilVisible(
        find.text('Version du 23/12/2026 (2)'),
        200,
        scrollable: liste,
      );
    });

    testWidgets('EF-62 : profil du client en échec : « Réessayer », puis contenu', (tester) async {
      reponseConnexion = corpsConnexion();
      stockage.session = const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(id: 'u-1', telephone: '+212610000001', role: 'CLIENT'),
      );
      await demarrer(tester, Saveur.client, reprise: null);
      await verifierReessayer(
        tester,
        api,
        ouvrir: find.byKey(const Key('bouton-profil')),
        contenu: find.text('Salma'),
      );
    });

    testWidgets('profil puis suppression du compte, confirmée par le mot de passe', (tester) async {
      reponseConnexion = corpsConnexion();
      stockage.session = const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(id: 'u-1', telephone: '+212610000001', role: 'CLIENT'),
      );
      await demarrer(tester, Saveur.client);
      await tester.tap(find.byKey(const Key('bouton-profil')));
      await tester.pumpAndSettle();
      expect(find.text('Salma'), findsOneWidget);

      await tester.tap(find.byKey(const Key('bouton-supprimer-compte')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const Key('champ-mdp-suppression')), 'pas-le-bon');
      await tester.tap(find.byKey(const Key('bouton-confirmer-suppression')));
      await tester.pumpAndSettle();
      expect(find.text('Mot de passe incorrect'), findsOneWidget);

      await tester.enterText(find.byKey(const Key('champ-mdp-suppression')), 'mon-mot-de-passe');
      await tester.tap(find.byKey(const Key('bouton-confirmer-suppression')));
      await tester.pumpAndSettle();
      expect(find.text('Connexion'), findsOneWidget);
      expect(stockage.session, isNull);
      // L'API a déjà révoqué les jetons : pas d'appel de déconnexion.
      expect(api.nombre('/auth/deconnexion'), 0);
    });
  });
}
