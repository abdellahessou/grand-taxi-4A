import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Erreur traduite pour l'utilisateur : [message] est affichable tel quel. Toute exception
/// montrée à l'écran passe par [ErreurApi.depuis] ; le détail technique va dans la console.
class ErreurApi implements Exception {
  const ErreurApi(this.message, {this.statut, this.reseau = false});

  /// Code HTTP, null si le serveur n'a pas répondu.
  final int? statut;

  /// Vrai si le serveur est injoignable (pas de réseau, API arrêtée, délai dépassé).
  final bool reseau;
  final String message;

  static const _injoignable = ErreurApi(
    'Serveur injoignable. Vérifiez votre connexion et réessayez.',
    reseau: true,
  );
  static const _lent = ErreurApi('Le serveur ne répond pas. Réessayez.', reseau: true);
  static const _generique = 'Une erreur est survenue. Réessayez.';

  /// Textes jamais affichés : ceux de NestJS et de class-validator par défaut, en anglais, et
  /// ceux qui parlent des jetons (l'utilisateur lit « Session expirée »).
  static final _technique = RegExp(
    r'^Cannot (GET|POST|PATCH|PUT|DELETE) |^Validation failed| must | should |^Jeton |^Refresh token ',
  );

  /// Message métier renvoyé par NestJS : { message: string | string[] }, en français côté API.
  static String? _messageServeur(Object? corps) {
    if (corps is! Map) return null;
    final m = corps['message'];
    final lignes = (m is List ? m : [m]).whereType<String>().where(
      (l) => l.isNotEmpty && !_technique.hasMatch(l),
    );
    return lignes.isEmpty ? null : lignes.join('\n');
  }

  factory ErreurApi.depuis(Object erreur) {
    if (erreur is ErreurApi) return erreur;
    if (erreur is TimeoutException) return _lent;
    if (erreur is! DioException) {
      debugPrint('[erreur] $erreur');
      return const ErreurApi(_generique);
    }
    switch (erreur.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.transformTimeout:
        return _lent;
      case DioExceptionType.connectionError:
      case DioExceptionType.badCertificate:
        return _injoignable;
      case DioExceptionType.badResponse:
        final statut = erreur.response?.statusCode;
        // 5xx : le texte de NestJS (« Internal server error ») n'aide pas l'utilisateur.
        final serveur = (statut ?? 500) >= 500 ? null : _messageServeur(erreur.response?.data);
        // Jeton expiré et renouvellement impossible (IntercepteurJetons) : on dit pourquoi.
        final cause = erreur.error;
        final renouvellement = cause is ErreurApi ? cause.message : null;
        return ErreurApi(serveur ?? renouvellement ?? _parDefaut(statut), statut: statut);
      case DioExceptionType.cancel:
        return const ErreurApi('Requête annulée.');
      case DioExceptionType.unknown:
        // Connexion coupée en route (HttpException, SocketException, TLS…), ou réponse illisible
        // et panne de l'app. Dans tous les cas on ignore si la demande a abouti : [reseau] reste
        // vrai, pour que la même demande soit rejouée.
        final cause = erreur.error;
        debugPrint('[erreur] ${erreur.requestOptions.path} : $cause');
        return switch (cause) {
          FormatException() ||
          PlatformException() ||
          Error() => const ErreurApi(_generique, reseau: true),
          _ => _injoignable,
        };
    }
  }

  static String _parDefaut(int? statut) => switch (statut) {
    400 => 'Requête invalide.',
    401 => 'Session expirée. Reconnectez-vous.',
    403 => 'Action non autorisée.',
    404 => 'Introuvable.',
    409 => 'Conflit : la donnée a changé entre-temps.',
    429 => 'Trop de tentatives. Attendez une minute.',
    null || >= 500 => 'Le serveur a rencontré un problème. Réessayez dans un instant.',
    _ => _generique,
  };

  @override
  String toString() => message;
}

/// EF-62 : par défaut, Riverpod relance seul un chargement en échec, jusqu’à 10 fois (près de 40 s
/// d’attente), et l’écran reste sur le chargement. Sans reprise automatique, l’erreur et
/// « Réessayer » s’affichent tout de suite.
Duration? sansReprise(int essai, Object erreur) => null;
