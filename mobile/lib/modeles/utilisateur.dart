import 'json.dart';

/// Utilisateur renvoyé par POST /auth/connexion (UtilisateurPublic côté API).
class Utilisateur {
  const Utilisateur({required this.id, required this.telephone, required this.role});

  factory Utilisateur.fromJson(Json json) => Utilisateur(
    id: lireChamp<String>(json, 'id'),
    telephone: lireChamp<String>(json, 'telephone'),
    role: lireChamp<String>(json, 'role'),
  );

  final String id;
  final String telephone;

  /// CLIENT, CHAUFFEUR, ADMIN ou SUPPORT.
  final String role;

  Json toJson() => {'id': id, 'telephone': telephone, 'role': role};

  @override
  bool operator ==(Object other) =>
      other is Utilisateur && other.id == id && other.telephone == telephone && other.role == role;

  @override
  int get hashCode => Object.hash(id, telephone, role);
}

/// Paire de jetons (Jetons côté API). Le refresh n'est utilisable qu'une fois (rotation).
class Jetons {
  const Jetons({required this.acces, required this.refresh});

  factory Jetons.fromJson(Json json) =>
      Jetons(acces: lireChamp<String>(json, 'acces'), refresh: lireChamp<String>(json, 'refresh'));

  final String acces;
  final String refresh;
}
