import 'package:dio/dio.dart';

import 'gestionnaire_jetons.dart';
import 'intercepteur_jetons.dart';

/// Options communes : délais courts, l'utilisateur ne doit pas attendre 60 s un serveur
/// injoignable (perte de réseau, défi 2).
BaseOptions optionsDeBase(String apiUrl) => BaseOptions(
  baseUrl: apiUrl,
  connectTimeout: const Duration(seconds: 8),
  receiveTimeout: const Duration(seconds: 15),
  sendTimeout: const Duration(seconds: 15),
  contentType: Headers.jsonContentType,
  responseType: ResponseType.json,
);

/// Dio de l'app : toutes les requêtes portent le jeton et survivent à son expiration.
Dio creerDio(String apiUrl, GestionnaireJetons jetons) {
  final dio = Dio(optionsDeBase(apiUrl));
  dio.interceptors.add(IntercepteurJetons(dio: dio, jetons: jetons));
  return dio;
}
