/// D2 : une base de code, deux apps. La saveur (flavor) est fixée par le point d'entrée
/// (lib/main_client.dart ou lib/main_chauffeur.dart) et, sur Android, par le flavor Gradle
/// du même nom, qui donne l'identifiant d'application.
enum Saveur {
  client(role: 'CLIENT', identifiantApplication: 'ma.emsi.grandtaxi.client'),
  chauffeur(role: 'CHAUFFEUR', identifiantApplication: 'ma.emsi.grandtaxi.chauffeur');

  const Saveur({required this.role, required this.identifiantApplication});

  /// Rôle attendu à la connexion : un CHAUFFEUR ne se connecte pas dans l'app client.
  final String role;

  /// applicationId Android du flavor. Sert aussi de User-Agent pour les tuiles OSM (D6).
  final String identifiantApplication;

  /// Le chauffeur conduit : thème sombre, moins éblouissant la nuit (5C, ENF-09).
  bool get themeSombre => this == Saveur.chauffeur;
}
