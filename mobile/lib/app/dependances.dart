import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/stockage_jetons.dart';
import '../config/configuration.dart';
import '../config/saveur.dart';
import '../reseau/client_api.dart';
import '../reseau/gestionnaire_jetons.dart';

/// D1 : les dépendances sont des providers Riverpod. Les tests remplacent celles qui
/// touchent au monde extérieur (stockage, Dio) par des doublures, avec overrides.

/// Fixée par le point d'entrée (main_client.dart / main_chauffeur.dart).
final saveurProvider = Provider<Saveur>(
  (ref) => throw UnimplementedError('saveurProvider doit être fixé par le point d’entrée'),
);

final configurationProvider = Provider<Configuration>((ref) => Configuration.depuisEnvironnement());

final stockageJetonsProvider = Provider<StockageJetons>((ref) => StockageSecurise());

final gestionnaireJetonsProvider = Provider<GestionnaireJetons>((ref) {
  final g = GestionnaireJetons(
    stockage: ref.watch(stockageJetonsProvider),
    dioSansJeton: Dio(optionsDeBase(ref.watch(configurationProvider).apiUrl)),
  );
  ref.onDispose(g.fermer);
  return g;
});

/// Dio de l'app, avec le jeton et son renouvellement automatique.
final dioProvider = Provider<Dio>(
  (ref) => creerDio(ref.watch(configurationProvider).apiUrl, ref.watch(gestionnaireJetonsProvider)),
);
