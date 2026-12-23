/// Protection côté app : les tests de bout en bout refusent l'API de développement.
/// Fonctions pures, testées dans test/e2e/garde_test.dart (sans émulateur).
library;

const portDeveloppement = 3000;

class CibleInterdite implements Exception {
  const CibleInterdite(this.message);

  final String message;

  @override
  String toString() => 'REFUSÉ : $message';
}

/// [api] et [pilote] viennent de --dart-define, donnés par « npm run test:e2e ». Absents, l'app
/// prendrait son adresse par défaut (port 3000) : le test s'arrête avant de l'ouvrir.
void verifierAdresses({required String api, required String pilote}) {
  for (final (nom, valeur) in [('API_URL', api), ('PILOTE_URL', pilote)]) {
    final uri = Uri.tryParse(valeur);
    if (valeur.isEmpty || uri == null || !uri.hasPort) {
      throw CibleInterdite('$nom absente ou sans port : lancer « npm run test:e2e » dans backend/');
    }
    if (uri.port == portDeveloppement) {
      throw CibleInterdite('$nom vise le port $portDeveloppement, celui de l’API de développement');
    }
  }
  if (Uri.parse(api).port == Uri.parse(pilote).port) {
    throw const CibleInterdite('API_URL et PILOTE_URL sont identiques');
  }
}

/// Le pilote annonce la base sur laquelle l'API de test écrit.
void verifierBase(Object? base) {
  if (base is! String || !base.endsWith('_test')) {
    throw CibleInterdite('le pilote annonce la base « $base », pas une base de test');
  }
}
