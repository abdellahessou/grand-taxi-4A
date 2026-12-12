/// D4 : modèles écrits à la main. Ces fonctions lisent un champ avec son type attendu et
/// lèvent une [FormatException] claire si l'API renvoie autre chose, au lieu d'un cast
/// qui échouerait plus loin dans l'interface.
typedef Json = Map<String, dynamic>;

Json lireObjet(Object? brut, [String contexte = 'réponse']) {
  if (brut is Map<String, dynamic>) return brut;
  if (brut is Map) return brut.map((k, v) => MapEntry(k.toString(), v));
  throw FormatException('$contexte : objet JSON attendu, reçu ${brut.runtimeType}');
}

List<Object?> lireListe(Object? brut, [String contexte = 'réponse']) {
  if (brut is List) return brut;
  throw FormatException('$contexte : liste JSON attendue, reçu ${brut.runtimeType}');
}

T lireChamp<T>(Json json, String cle) {
  final v = json[cle];
  if (v is T) return v;
  throw FormatException('Champ « $cle » : ${T.toString()} attendu, reçu ${v.runtimeType}');
}

/// Les nombres JSON arrivent en int ou en double selon leur valeur.
double lireDouble(Json json, String cle) => lireChamp<num>(json, cle).toDouble();

double? lireDoubleOuNul(Json json, String cle) => json[cle] == null ? null : lireDouble(json, cle);
