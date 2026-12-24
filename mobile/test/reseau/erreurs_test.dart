import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/reseau/erreurs.dart';
import 'package:grand_taxi/reseau/gestionnaire_jetons.dart';

/// Défaut n° 13 : aucun texte technique à l'écran, quelle que soit l'erreur.
void main() {
  const injoignable = 'Serveur injoignable. Vérifiez votre connexion et réessayez.';
  const lent = 'Le serveur ne répond pas. Réessayez.';
  const generique = 'Une erreur est survenue. Réessayez.';
  const serveur = 'Le serveur a rencontré un problème. Réessayez dans un instant.';
  final requete = RequestOptions(path: '/reservations');

  DioException dio(DioExceptionType type, [Object? cause]) => DioException(
    requestOptions: requete,
    type: type,
    error: cause,
    message: 'texte technique de Dio',
  );
  DioException reponse(int statut, [Object? corps]) => DioException(
    requestOptions: requete,
    type: DioExceptionType.badResponse,
    response: Response(requestOptions: requete, statusCode: statut, data: corps),
  );
  DioException jetonRefuse(Object cause) =>
      reponse(401, {'message': "Jeton d'accès invalide"}).copyWith(error: cause);
  const coupure = HttpException('Connection reset by peer');

  final cas = <(String, Object, String, bool)>[
    ('connexion impossible', dio(DioExceptionType.connectionError), injoignable, true),
    ('connexion coupée (HttpException)', dio(DioExceptionType.unknown, coupure), injoignable, true),
    (
      'SocketException',
      dio(DioExceptionType.unknown, const SocketException('Failed host lookup')),
      injoignable,
      true,
    ),
    (
      'HandshakeException',
      dio(DioExceptionType.unknown, const HandshakeException('CERTIFICATE_VERIFY_FAILED')),
      injoignable,
      true,
    ),
    ('certificat refusé', dio(DioExceptionType.badCertificate), injoignable, true),
    ('exception réseau hors de Dio', coupure, generique, false),
    ('délai de connexion', dio(DioExceptionType.connectionTimeout), lent, true),
    ('délai d’envoi', dio(DioExceptionType.sendTimeout), lent, true),
    ('délai de réponse', dio(DioExceptionType.receiveTimeout), lent, true),
    ('TimeoutException', TimeoutException('Future not completed'), lent, true),
    (
      'réponse qui n’est pas du JSON',
      dio(DioExceptionType.unknown, const FormatException('Unexpected character')),
      generique,
      true,
    ),
    ('requête annulée', dio(DioExceptionType.cancel), 'Requête annulée.', false),
    ('500 de NestJS', reponse(500, {'message': 'Internal server error'}), serveur, false),
    ('502 en HTML', reponse(502, '<html>Bad Gateway</html>'), serveur, false),
    ('route inconnue', reponse(404, {'message': 'Cannot GET /x'}), 'Introuvable.', false),
    (
      'validation en anglais',
      reponse(400, {
        'message': ['telephone must be shorter than or equal to 25 characters'],
      }),
      'Requête invalide.',
      false,
    ),
    (
      'jeton expiré, renouvellement sans réseau',
      jetonRefuse(ErreurApi.depuis(dio(DioExceptionType.connectionError))),
      injoignable,
      false,
    ),
    (
      'jeton expiré, session perdue',
      jetonRefuse(const SessionPerdue('Refresh token invalide')),
      'Session expirée. Reconnectez-vous.',
      false,
    ),
    ('409 sans corps', reponse(409), 'Conflit : la donnée a changé entre-temps.', false),
    ('statut inattendu', reponse(418), generique, false),
    ('champ manquant dans la réponse', const FormatException('Champ « id »'), generique, false),
    ('TypeError', TypeError(), generique, false),
    ('stockage sécurisé', PlatformException(code: 'Exception'), generique, false),
  ];
  for (final (nom, erreur, attendu, reseau) in cas) {
    test(nom, () {
      final e = ErreurApi.depuis(erreur);
      expect((e.message, e.reseau), (attendu, reseau));
      expect('$e', attendu);
    });
  }

  test('les messages métier de l’API restent inchangés', () {
    const metier = 'Plus assez de places dans ce taxi';
    final e = ErreurApi.depuis(reponse(409, {'message': metier}));
    expect((e.message, e.statut, e.reseau), (metier, 409, false));
    final deux = reponse(400, {
      'message': ['Le consentement est obligatoire', 'prenom should not be empty'],
    });
    expect(ErreurApi.depuis(deux).message, 'Le consentement est obligatoire');
  });

  test('le code des deux apps n’affiche jamais une exception telle quelle', () {
    // Une exception ne passe à l'écran que par ErreurApi.depuis. Les traces (debugPrint) et les
    // messages d'exceptions internes ne sont pas affichés.
    final suspect = RegExp(r'\$(e|err|erreur|error|exception)\b(?!\w)|\$\{(e|err|erreur|error)\.');
    final trouves = <String>[
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>())
        if (f.path.endsWith('.dart') && !f.path.contains('l10n'))
          for (final (i, ligne) in f.readAsLinesSync().indexed)
            if (suspect.hasMatch(ligne) && !ligne.contains('debugPrint(')) '${f.path}:${i + 1}',
    ];
    expect(trouves, isEmpty);
  });
}
