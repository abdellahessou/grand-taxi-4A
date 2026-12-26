import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/app/dependances.dart';
import 'package:grand_taxi/auth/session.dart';
import 'package:grand_taxi/auth/stockage_jetons.dart';
import 'package:grand_taxi/chauffeur/chauffeur_depot.dart';
import 'package:grand_taxi/chauffeur/file_actions.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/modeles/utilisateur.dart';
import 'package:grand_taxi/reseau/client_api.dart';
import 'package:grand_taxi/reseau/erreurs.dart';
import 'package:grand_taxi/reseau/gestionnaire_jetons.dart';

import '../support/app_client.dart' show reservationApi;
import '../support/doublures.dart';
import 'emetteur_file_test.dart' show StockageMemoireFile;

/// Stockage lent, comme shared_preferences : chaque accès rend la main.
class _StockageLent extends StockageMemoireFile {
  @override
  Future<String?> lire() async {
    await Future<void>.delayed(Duration.zero);
    final lu = valeur;
    await Future<void>.delayed(Duration.zero);
    return lu;
  }

  @override
  Future<void> ecrire(String? v) async {
    await Future<void>.delayed(Duration.zero);
    valeur = v;
  }
}

/// Défaut n° 14 : un DÉPOSÉ ne sort de la file que si le serveur l'a accepté ou refusé pour de
/// bon. Le jeton d'accès est expiré quand [jetonExpire] est vrai : chaque requête reçoit 401 et
/// l'app demande un nouveau jeton.
void main() {
  late ApiSimulee api;
  late StockageMemoire session;
  late StockageMemoireFile stockage;
  late ProviderContainer container;
  late FileActions file;
  late FutureOr<ReponseSimulee> Function(RequestOptions) depose;
  late ReponseSimulee Function(RequestOptions) renouveler;
  var jetonExpire = false;

  ReponseSimulee faite(RequestOptions r) =>
      ReponseSimulee(200, reservationApi(id: r.path.split('/')[2], etat: 'TERMINEE'));

  List<String> envoyees() => [
    for (final r in api.requetes)
      if (r.path.endsWith('/depose')) r.path.split('/')[2],
  ];

  setUp(() async {
    jetonExpire = false;
    depose = faite;
    renouveler = (_) => const ReponseSimulee(200, {'acces': 'acces-2', 'refresh': 'refresh-2'});
    api = ApiSimulee((r) {
      if (r.path == '/auth/rafraichir') {
        final reponse = renouveler(r);
        if (reponse.statut == 200) jetonExpire = false;
        return reponse;
      }
      if (jetonExpire) return const ReponseSimulee(401, {'message': 'Jeton invalide ou expiré'});
      return depose(r);
    });
    session = StockageMemoire()
      ..session = const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(id: 'u-9', telephone: '+212610000002', role: 'CHAUFFEUR'),
      );
    final jetons = GestionnaireJetons(
      stockage: session,
      dioSansJeton: Dio(optionsDeBase('http://api.test'))..httpClientAdapter = api,
    );
    stockage = StockageMemoireFile();
    container = ProviderContainer(
      overrides: [
        saveurProvider.overrideWithValue(Saveur.chauffeur),
        stockageJetonsProvider.overrideWithValue(session),
        gestionnaireJetonsProvider.overrideWithValue(jetons),
        dioProvider.overrideWithValue(creerDio('http://api.test', jetons)..httpClientAdapter = api),
        stockageFileProvider.overrideWithValue(stockage),
      ],
    );
    addTearDown(container.dispose);
    container.listen(sessionProvider, (_, _) {});
    await laisserPasser();
    file = container.read(fileActionsProvider);
  });

  group('renouvellement du jeton raté : la dépose reste, le chauffeur reste connecté', () {
    for (final (nom, panne) in <(String, ReponseSimulee Function(RequestOptions))>[
      ('réseau coupé', coupureReseau),
      ('erreur 503', (_) => const ReponseSimulee(503)),
      ('trop de demandes (429)', (_) => const ReponseSimulee(429)),
    ]) {
      test(nom, () async {
        jetonExpire = true;
        renouveler = panne;
        expect(await file.deposer('r-1'), isFalse);
        expect(await file.deposer('r-2'), isFalse);
        expect(await file.enAttente(), ['r-1', 'r-2']);
        expect(container.read(sessionProvider), isA<SessionConnectee>());
        expect(session.session!.jetons.refresh, 'refresh-1');

        // Le serveur répond de nouveau : tout part, dans l'ordre.
        renouveler = (_) => const ReponseSimulee(200, {'acces': 'acces-2', 'refresh': 'refresh-2'});
        api.requetes.clear();
        await file.rejouer();
        expect(await file.enAttente(), isEmpty);
        expect(envoyees().toSet().toList(), ['r-1', 'r-2']);
      });
    }
  });

  test('jeton révoqué ou compte suspendu : session finie, dépose gardée', () async {
    jetonExpire = true;
    renouveler = (_) => const ReponseSimulee(403, {'message': 'Compte suspendu'});
    expect(await file.deposer('r-1'), isFalse);
    await laisserPasser();
    expect(container.read(sessionProvider), isA<SessionDeconnectee>());
    expect(stockage.valeur, jsonEncode(['r-1']));
  });

  test('la file est rangée par chauffeur : un autre compte ne la rejoue pas', () async {
    final prefs = ProviderContainer(
      overrides: [
        saveurProvider.overrideWithValue(Saveur.chauffeur),
        stockageJetonsProvider.overrideWithValue(session),
      ],
    );
    addTearDown(prefs.dispose);
    prefs.listen(sessionProvider, (_, _) {});
    await laisserPasser();
    expect((prefs.read(stockageFileProvider) as StockagePreferences).cle, endsWith('.u-9'));
  });

  group('réponse du serveur', () {
    for (final statut in [401, 403, 408, 425, 429, 500, 502, 503]) {
      test('$statut : provisoire, la dépose reste', () async {
        depose = (_) => ReponseSimulee(statut);
        expect(await file.deposer('r-1'), isFalse);
        expect(await file.enAttente(), ['r-1']);
      });
    }
    for (final statut in [400, 404, 409]) {
      test('$statut : refus définitif, la suivante part', () async {
        depose = (r) => r.path.contains('r-1') ? ReponseSimulee(statut) : faite(r);
        stockage.valeur = jsonEncode(['r-1', 'r-2']);
        await file.rejouer();
        expect(await file.enAttente(), isEmpty);
        expect(envoyees(), ['r-1', 'r-2']);
      });
    }
  });

  test('ordre : la première bloquée retient les suivantes', () async {
    stockage.valeur = jsonEncode(['r-1', 'r-2']);
    depose = (r) => r.path.contains('r-1') ? const ReponseSimulee(429) : faite(r);
    await file.rejouer();
    expect(envoyees(), ['r-1']);
    expect(await file.enAttente(), ['r-1', 'r-2']);
  });

  test('réponse perdue : renvoyée, « déjà faite » (200) la retire', () async {
    var perdre = true;
    depose = (r) {
      if (perdre) coupureReseau(r); // traitée par le serveur, mais la réponse s'est perdue
      return faite(r);
    };
    expect(await file.deposer('r-1'), isFalse);
    perdre = false;
    await file.rejouer();
    expect(envoyees(), ['r-1', 'r-1']);
    expect(await file.enAttente(), isEmpty);
  });

  test('dépose ajoutée pendant un envoi : ni perdue, ni laissée en attente', () async {
    final lent = _StockageLent();
    final f = FileActions(container.read(chauffeurDepotProvider), lent);
    final premiere = Completer<void>();
    depose = (r) async {
      if (r.path.contains('r-1')) await premiere.future;
      return faite(r);
    };
    final a = f.deposer('r-1');
    await laisserPasser();
    premiere.complete();
    final b = f.deposer('r-2');
    expect(await Future.wait([a, b]), [true, true]);
    expect(envoyees(), ['r-1', 'r-2']);
    expect(lent.valeur, isNull);
  });

  test('À BORD et ABSENT ne passent pas par la file : l’erreur remonte, à refaire', () async {
    jetonExpire = true;
    renouveler = coupureReseau;
    final depot = container.read(chauffeurDepotProvider);
    for (final action in [ActionChauffeur.priseEnCharge, ActionChauffeur.absent]) {
      await expectLater(depot.action('r-1', action), throwsA(isA<ErreurApi>()));
    }
    expect(await file.enAttente(), isEmpty);
    expect(container.read(sessionProvider), isA<SessionConnectee>());
  });
}
