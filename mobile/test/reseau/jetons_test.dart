import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/auth/stockage_jetons.dart';
import 'package:grand_taxi/modeles/utilisateur.dart';
import 'package:grand_taxi/reseau/client_api.dart';
import 'package:grand_taxi/reseau/erreurs.dart';
import 'package:grand_taxi/reseau/gestionnaire_jetons.dart';
import 'package:grand_taxi/reseau/intercepteur_jetons.dart';

import '../support/doublures.dart';

/// D3 : rafraîchissement du jeton (rotation à usage unique côté API).
void main() {
  const utilisateur = Utilisateur(id: 'u-1', telephone: '+212610000001', role: 'CLIENT');
  late StockageMemoire stockage;
  late ApiSimulee api;
  late GestionnaireJetons jetons;
  late Dio dio;

  /// L'API accepte un seul jeton d'accès valide et un seul refresh valide, comme le serveur
  /// réel : chaque refresh consommé est remplacé par le suivant.
  var accesValide = 'acces-2';
  var refreshValide = 'refresh-1';
  var generation = 1;
  Completer<void>? retenirRafraichissement;

  setUp(() {
    accesValide = 'acces-2';
    refreshValide = 'refresh-1';
    generation = 1;
    retenirRafraichissement = null;
    stockage = StockageMemoire(
      const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: utilisateur,
      ),
    );
    api = ApiSimulee((r) async {
      if (r.path == '/auth/rafraichir') {
        await retenirRafraichissement?.future;
        final presente = (r.data as Map)['refreshToken'];
        if (presente != refreshValide) {
          return const ReponseSimulee(401, {'message': 'Refresh token invalide'});
        }
        generation++;
        refreshValide = 'refresh-$generation';
        accesValide = 'acces-$generation';
        return ReponseSimulee(200, {
          'acces': accesValide,
          'refresh': refreshValide,
          'accesExpireDansS': 900,
        });
      }
      if (r.path == '/auth/connexion') {
        return const ReponseSimulee(401, {'message': 'Téléphone ou mot de passe incorrect'});
      }
      return bearer(r) == accesValide
          ? ReponseSimulee(200, {'chemin': r.path})
          : const ReponseSimulee(401, {'message': 'Unauthorized'});
    });
    final sansJetonDio = Dio(optionsDeBase('http://api.test'))..httpClientAdapter = api;
    jetons = GestionnaireJetons(stockage: stockage, dioSansJeton: sansJetonDio);
    dio = creerDio('http://api.test', jetons)..httpClientAdapter = api;
  });

  test('ajoute le jeton d’accès à chaque requête', () async {
    accesValide = 'acces-1';
    final r = await dio.get<Object?>('/lignes');
    expect(r.statusCode, 200);
    expect(bearer(api.requetes.single), 'acces-1');
  });

  test('sur un 401 : renouvelle le jeton, enregistre la nouvelle paire et rejoue', () async {
    final r = await dio.get<Object?>('/lignes');
    expect(r.statusCode, 200);
    expect(api.nombre('/auth/rafraichir'), 1);
    expect(api.envois.where((e) => e.$1 == '/lignes').map((e) => e.$2), ['acces-1', 'acces-2']);
    expect(stockage.session!.jetons.refresh, 'refresh-2');
    expect(stockage.session!.jetons.acces, 'acces-2');
  });

  test('trois 401 simultanés : un seul rafraîchissement, les trois requêtes aboutissent', () async {
    retenirRafraichissement = Completer<void>();
    final requetes = [
      dio.get<Object?>('/lignes'),
      dio.get<Object?>('/reservations'),
      dio.get<Object?>('/services/courant'),
    ];
    await laisserPasser();
    retenirRafraichissement!.complete();
    final reponses = await Future.wait(requetes);
    expect(reponses.map((r) => r.statusCode), [200, 200, 200]);
    // Avec deux rafraîchissements, le second aurait présenté refresh-1 déjà consommé.
    expect(api.nombre('/auth/rafraichir'), 1);
  });

  for (final (statut, corps) in [
    (409, 'Réservation déjà terminée'),
    (401, 'Mot de passe actuel incorrect'),
  ]) {
    test('n° 14 : jeton renouvelé puis requête refusée ($statut) : l’erreur est rendue', () async {
      final normal = api.serveur;
      api.serveur = (r) async {
        final reponse = await normal(r);
        return r.path == '/lignes' && reponse.statut == 200
            ? ReponseSimulee(statut, {'message': corps})
            : reponse;
      };
      const limite = Duration(seconds: 2);
      for (var i = 0; i < 2; i++) {
        await expectLater(
          dio.get<Object?>('/lignes').timeout(limite),
          throwsA(isA<DioException>().having((e) => e.response?.statusCode, 'statut', statut)),
        );
      }
      // Une erreur ne bloque pas les requêtes suivantes.
      final r = await dio.get<Object?>('/reservations').timeout(limite);
      expect(r.statusCode, 200);
      expect(stockage.session, isNotNull);
    });
  }

  test('refresh refusé : session perdue, jetons effacés, erreur d’origine rendue', () async {
    refreshValide = 'autre';
    final pertes = <SessionPerdue>[];
    jetons.sessionPerdue.listen(pertes.add);
    await expectLater(
      dio.get<Object?>('/lignes'),
      throwsA(
        isA<DioException>()
            .having((e) => e.response?.statusCode, 'statut', 401)
            .having((e) => e.error, 'cause', isA<SessionPerdue>()),
      ),
    );
    await laisserPasser();
    expect(pertes, hasLength(1));
    expect(stockage.session, isNull);
    expect(await jetons.jetonAcces(), isNull);
  });

  test('panne réseau pendant le rafraîchissement : les jetons sont gardés', () async {
    api.serveur = (r) => r.path == '/auth/rafraichir'
        ? coupureReseau(r)
        : const ReponseSimulee(401, {'message': 'Unauthorized'});
    await expectLater(
      dio.get<Object?>('/lignes'),
      throwsA(isA<DioException>().having((e) => e.error, 'cause', isA<ErreurApi>())),
    );
    expect(stockage.session!.jetons.refresh, 'refresh-1');
  });

  test('un jeton déjà renouvelé par un autre appel n’en déclenche pas un second', () async {
    final premier = await jetons.rafraichir(jetonEchoue: 'acces-1');
    final second = await jetons.rafraichir(jetonEchoue: 'acces-1');
    expect(premier, 'acces-2');
    expect(second, 'acces-2');
    expect(api.nombre('/auth/rafraichir'), 1);
  });

  test('pas de rafraîchissement pour une requête sans jeton (connexion)', () async {
    await expectLater(
      dio.post<Object?>('/auth/connexion', options: Options(extra: {sansJeton: true})),
      throwsA(isA<DioException>().having((e) => e.response?.statusCode, 'statut', 401)),
    );
    expect(api.nombre('/auth/rafraichir'), 0);
    expect(bearer(api.requetes.single), isNull);
  });

  test('ErreurApi reprend le message en français renvoyé par NestJS', () async {
    try {
      await dio.post<Object?>('/auth/connexion', options: Options(extra: {sansJeton: true}));
      fail('401 attendu');
    } on DioException catch (e) {
      final erreur = ErreurApi.depuis(e);
      expect(erreur.statut, 401);
      expect(erreur.message, 'Téléphone ou mot de passe incorrect');
    }
  });
}
