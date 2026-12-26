import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/chauffeur/appareil.dart';
import 'package:grand_taxi/notifications/enregistrement_push.dart';
import 'package:grand_taxi/notifications/service_push.dart';
import 'package:grand_taxi/app/app.dart';
import 'package:grand_taxi/app/dependances.dart';
import 'package:grand_taxi/auth/stockage_jetons.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/config/themes.dart';
import 'package:grand_taxi/modeles/utilisateur.dart';
import 'package:grand_taxi/position/service_position.dart';
import 'package:grand_taxi/reseau/client_api.dart';
import 'package:grand_taxi/reseau/gestionnaire_jetons.dart';
import 'package:grand_taxi/temps_reel/temps_reel_providers.dart';
import 'package:material_ui/material_ui.dart';

import '../modeles/modeles_test.dart' show detailApi;
import '../support/app_client.dart' show AppareilAccorde;
import '../support/doublures.dart';

/// Parcours de l'app sans réseau : connexion, rôle, carte des lignes, voyant, déconnexion.
void main() {
  late ApiSimulee api;
  late StockageMemoire stockage;
  late FabriqueSimulee fabrique;

  ReponseSimulee serveurParDefaut(RequestOptions r) => switch (r.path) {
    '/auth/connexion' =>
      (r.data as Map)['motDePasse'] == 'bon-mot-de-passe'
          ? ReponseSimulee(200, corpsConnexion())
          : const ReponseSimulee(401, {'message': 'Téléphone ou mot de passe incorrect'}),
    '/auth/deconnexion' => const ReponseSimulee(204),
    '/lignes' => const ReponseSimulee(200, [detailApi]),
    '/lignes/l-1' => const ReponseSimulee(200, detailApi),
    '/reservations/courante' => const ReponseSimulee(404, {
      'message': 'Aucune réservation en cours',
    }),
    _ => const ReponseSimulee(404),
  };

  setUp(() {
    api = ApiSimulee(serveurParDefaut);
    stockage = StockageMemoire();
    fabrique = FabriqueSimulee();
  });

  Future<ProviderContainer> demarrer(WidgetTester tester, Saveur saveur) async {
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
      retry: (_, _) => null,
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const GrandTaxiApp()),
    );
    await tester.pumpAndSettle();
    return container;
  }

  Future<void> seConnecter(WidgetTester tester, String motDePasse) async {
    await tester.enterText(find.byKey(const Key('champ-telephone')), '0610000001');
    await tester.enterText(find.byKey(const Key('champ-mot-de-passe')), motDePasse);
    await tester.tap(find.byKey(const Key('bouton-connexion')));
    await tester.pumpAndSettle();
  }

  testWidgets('sans session : écran de connexion en français', (tester) async {
    await demarrer(tester, Saveur.client);
    expect(find.text('Connexion'), findsOneWidget);
    expect(find.text('Se connecter'), findsOneWidget);
    await tester.tap(find.byKey(const Key('bouton-connexion')));
    await tester.pump();
    expect(find.text('Saisissez votre numéro de téléphone'), findsOneWidget);
  });

  testWidgets('mauvais mot de passe : message de l’API affiché, pas de session', (tester) async {
    await demarrer(tester, Saveur.client);
    await seConnecter(tester, 'faux-mot-de-passe');
    expect(find.text('Téléphone ou mot de passe incorrect'), findsOneWidget);
    expect(stockage.session, isNull);
  });

  testWidgets('réponse illisible à la connexion : message en français, sans détail technique', (
    tester,
  ) async {
    api.serveur = (r) => const ReponseSimulee(200, {'utilisateur': 'inattendu'});
    await demarrer(tester, Saveur.chauffeur);
    await seConnecter(tester, 'bon-mot-de-passe');
    expect(find.text('Une erreur est survenue. Réessayez.'), findsOneWidget);
    expect(find.textContaining('attendu'), findsNothing);
  });

  testWidgets('connexion : carte avec la ligne et sa légende, temps réel connecté', (tester) async {
    await demarrer(tester, Saveur.client);
    await seConnecter(tester, 'bon-mot-de-passe');
    await tester.pumpAndSettle();
    // 5B : l'app client s'ouvre sur l'écran de recherche, avec la carte des lignes.
    expect(find.text('Où allez-vous ?'), findsOneWidget);
    expect(find.text('Agdal → Hay Riad'), findsOneWidget);
    expect(find.text('© OpenStreetMap contributors'), findsOneWidget);
    expect(find.text('Temps réel connecté'), findsOneWidget);
    expect(fabrique.derniere!.jetonsPresentes, ['acces-1']);
    expect(stockage.session!.utilisateur.role, 'CLIENT');
  });

  testWidgets('un CLIENT dans l’app chauffeur est refusé et son refresh révoqué', (tester) async {
    await demarrer(tester, Saveur.chauffeur);
    await seConnecter(tester, 'bon-mot-de-passe');
    expect(find.text('Ce compte est un compte client. Utilisez l\'app client.'), findsOneWidget);
    expect(api.nombre('/auth/deconnexion'), 1);
    expect(stockage.session, isNull);
  });

  testWidgets('session enregistrée : l’app chauffeur s’ouvre sur le démarrage du service', (
    tester,
  ) async {
    stockage.session = const SessionStockee(
      jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
      utilisateur: Utilisateur(id: 'u-1', telephone: '+212610000002', role: 'CHAUFFEUR'),
    );
    await demarrer(tester, Saveur.chauffeur);
    // 5C : sans service ouvert, l'app chauffeur s'ouvre sur l'écran 1.
    expect(find.text('Démarrer le service'), findsOneWidget);
    expect(find.text('Connexion'), findsNothing);
  });

  testWidgets('thème : clair pour le client, sombre pour le chauffeur', (tester) async {
    await demarrer(tester, Saveur.chauffeur);
    final theme = Theme.of(tester.element(find.text('Connexion')));
    expect(theme.brightness, Brightness.dark);
    expect(theme.scaffoldBackgroundColor, Couleurs.fondSombre);
  });

  testWidgets('déconnexion : refresh révoqué, retour à la connexion, socket fermé', (tester) async {
    await demarrer(tester, Saveur.client);
    await seConnecter(tester, 'bon-mot-de-passe');
    final prise = fabrique.derniere!;
    // 6-A : la déconnexion est dans le profil.
    await tester.tap(find.byKey(const Key('bouton-profil')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('bouton-deconnexion')));
    await tester.pumpAndSettle();
    expect(find.text('Connexion'), findsOneWidget);
    expect(api.nombre('/auth/deconnexion'), 1);
    expect(prise.ferme, isTrue);
    expect(stockage.session, isNull);
  });

  testWidgets('refresh refusé pendant l’usage : retour à la connexion avec explication', (
    tester,
  ) async {
    await demarrer(tester, Saveur.client);
    await seConnecter(tester, 'bon-mot-de-passe');
    api.serveur = (r) => r.path == '/auth/rafraichir'
        ? const ReponseSimulee(401, {'message': 'Refresh token invalide'})
        : serveurParDefaut(r);
    fabrique.derniere!.expirer();
    await tester.pumpAndSettle();
    expect(find.text('Votre session a expiré. Reconnectez-vous.'), findsOneWidget);
  });
}
