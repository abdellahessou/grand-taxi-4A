import 'json.dart';

/// Utilisateur renvoyé par POST /auth/connexion (UtilisateurPublic côté API).
class Utilisateur {
  const Utilisateur({
    required this.id,
    required this.telephone,
    required this.role,
    this.motDePasseTemporaire = false,
  });

  /// [motDePasseTemporaire] n'est pas dans la réponse de l'API (c'est doitChangerMotDePasse,
  /// à côté) : il n'est lu que depuis le stockage local, où l'app le garde entre deux
  /// lancements. Absent d'une session enregistrée avant 6-A : faux.
  factory Utilisateur.fromJson(Json json) => Utilisateur(
    id: lireChamp<String>(json, 'id'),
    telephone: lireChamp<String>(json, 'telephone'),
    role: lireChamp<String>(json, 'role'),
    motDePasseTemporaire: json['motDePasseTemporaire'] == true,
  );

  final String id;
  final String telephone;

  /// CLIENT, CHAUFFEUR, ADMIN ou SUPPORT.
  final String role;

  /// RM-20 / EF-51 (6-A) : compte créé par l'ADMIN ou réinitialisé par le support. L'app
  /// n'ouvre que l'écran de changement du mot de passe ; le serveur refuse tout le reste.
  final bool motDePasseTemporaire;

  Utilisateur avecMotDePasseTemporaire(bool v) =>
      Utilisateur(id: id, telephone: telephone, role: role, motDePasseTemporaire: v);

  Json toJson() => {
    'id': id,
    'telephone': telephone,
    'role': role,
    'motDePasseTemporaire': motDePasseTemporaire,
  };

  @override
  bool operator ==(Object other) =>
      other is Utilisateur &&
      other.id == id &&
      other.telephone == telephone &&
      other.role == role &&
      other.motDePasseTemporaire == motDePasseTemporaire;

  @override
  int get hashCode => Object.hash(id, telephone, role, motDePasseTemporaire);
}

/// Paire de jetons (Jetons côté API). Le refresh n'est utilisable qu'une fois (rotation).
class Jetons {
  const Jetons({required this.acces, required this.refresh});

  factory Jetons.fromJson(Json json) =>
      Jetons(acces: lireChamp<String>(json, 'acces'), refresh: lireChamp<String>(json, 'refresh'));

  final String acces;
  final String refresh;
}
