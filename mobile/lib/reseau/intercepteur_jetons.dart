import 'package:dio/dio.dart';

import 'gestionnaire_jetons.dart';

/// Clé de RequestOptions.extra : requête sans jeton (connexion, inscription).
const sansJeton = 'sansJeton';
const _retentee = 'retenteeApresRafraichissement';

/// D3 : ajoute « Authorization: Bearer » et, sur un 401, renouvelle le jeton puis rejoue la
/// requête une fois. QueuedInterceptor traite les erreurs l'une après l'autre : quand trois
/// requêtes échouent ensemble, la première rafraîchit, les deux suivantes voient que le
/// jeton a changé et rejouent directement (voir GestionnaireJetons.rafraichir).
class IntercepteurJetons extends QueuedInterceptor {
  IntercepteurJetons({required this.dio, required this.jetons});

  /// Le Dio qui porte cet intercepteur, pour rejouer la requête.
  final Dio dio;
  final GestionnaireJetons jetons;

  @override
  Future<void> onRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    if (options.extra[sansJeton] != true) {
      final acces = await jetons.jetonAcces();
      if (acces != null) options.headers['Authorization'] = 'Bearer $acces';
    }
    handler.next(options);
  }

  @override
  Future<void> onError(DioException err, ErrorInterceptorHandler handler) async {
    final options = err.requestOptions;
    final aRafraichir =
        err.response?.statusCode == 401 &&
        options.extra[sansJeton] != true &&
        options.extra[_retentee] != true;
    if (!aRafraichir) return handler.next(err);

    final echoue = (options.headers['Authorization'] as String?)?.replaceFirst('Bearer ', '');
    try {
      await jetons.rafraichir(jetonEchoue: echoue);
    } on Object catch (e) {
      // SessionPerdue ou panne passagère : on rend l'erreur d'origine, avec la cause.
      return handler.next(err.copyWith(error: e));
    }
    try {
      options.extra[_retentee] = true;
      final r = await dio.fetch<Object?>(options);
      handler.resolve(r);
    } on DioException catch (e) {
      handler.next(e);
    }
  }
}
