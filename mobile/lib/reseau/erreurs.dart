import 'package:dio/dio.dart';

/// Erreur de l'API traduite pour l'utilisateur. [message] est affichable tel quel.
class ErreurApi implements Exception {
  const ErreurApi(this.message, {this.statut, this.reseau = false});

  /// Code HTTP, null si le serveur n'a pas répondu.
  final int? statut;

  /// Vrai si le serveur est injoignable (pas de réseau, API arrêtée, délai dépassé).
  final bool reseau;
  final String message;

  /// Message renvoyé par NestJS : { message: string | string[] }, en français côté API.
  static String? _messageServeur(Object? corps) {
    if (corps is Map) {
      final m = corps['message'];
      if (m is String && m.isNotEmpty) return m;
      if (m is List && m.isNotEmpty) return m.join('\n');
    }
    return null;
  }

  factory ErreurApi.depuis(Object erreur) {
    if (erreur is ErreurApi) return erreur;
    if (erreur is! DioException) return ErreurApi('Erreur inattendue : $erreur');
    switch (erreur.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.transformTimeout:
        return const ErreurApi('Le serveur ne répond pas. Réessayez.', reseau: true);
      case DioExceptionType.connectionError:
        return const ErreurApi(
          'Serveur injoignable. Vérifiez la connexion et que l’API est démarrée.',
          reseau: true,
        );
      case DioExceptionType.badResponse:
        final statut = erreur.response?.statusCode;
        final serveur = _messageServeur(erreur.response?.data);
        return ErreurApi(serveur ?? _parDefaut(statut), statut: statut);
      case DioExceptionType.cancel:
        return const ErreurApi('Requête annulée.');
      case DioExceptionType.badCertificate:
      case DioExceptionType.unknown:
        return ErreurApi('Erreur réseau : ${erreur.message ?? erreur.error}', reseau: true);
    }
  }

  static String _parDefaut(int? statut) => switch (statut) {
    400 => 'Requête invalide.',
    401 => 'Session expirée. Reconnectez-vous.',
    403 => 'Action non autorisée.',
    404 => 'Introuvable.',
    409 => 'Conflit : la donnée a changé entre-temps.',
    429 => 'Trop de tentatives. Attendez une minute.',
    _ => 'Erreur du serveur ($statut).',
  };

  @override
  String toString() => message;
}

/// EF-62 : par défaut, Riverpod relance seul un chargement en échec, jusqu’à 10 fois (près de 40 s
/// d’attente), et l’écran reste sur le chargement. Sans reprise automatique, l’erreur et
/// « Réessayer » s’affichent tout de suite.
Duration? sansReprise(int essai, Object erreur) => null;
