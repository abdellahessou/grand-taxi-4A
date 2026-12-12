import 'package:flutter/foundation.dart';

/// Réglages fixés à la compilation par --dart-define, pour ne rien mettre en dur :
///   --dart-define=API_URL=http://10.0.2.2:3000   (émulateur Android : 10.0.2.2 = le poste)
///   --dart-define=API_URL=http://localhost:3000  (Chrome)
class Configuration {
  const Configuration({required this.apiUrl});

  /// Sans API_URL : 10.0.2.2 sur l'émulateur, localhost dans le navigateur.
  factory Configuration.depuisEnvironnement() {
    const defini = String.fromEnvironment('API_URL');
    final url = defini.isNotEmpty
        ? defini
        : kIsWeb
        ? 'http://localhost:3000'
        : 'http://10.0.2.2:3000';
    return Configuration(apiUrl: url.replaceAll(RegExp(r'/+$'), ''));
  }

  /// Adresse de l'API REST, qui sert aussi socket.io (même port).
  final String apiUrl;
}
