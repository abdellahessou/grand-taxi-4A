import 'package:material_ui/material_ui.dart';

/// Couleurs relevées sur les maquettes de l'étape 3 (docs/maquettes).
abstract final class Couleurs {
  // App client : fond clair, action principale bleue.
  static const fondClair = Color(0xFFF5F4F0);
  static const bleu = Color(0xFF1F4FD8);
  static const texteClair = Color(0xFF16171A);

  // App chauffeur : fond sombre, accent bleu clair, action « Démarrer » verte.
  static const fondSombre = Color(0xFF111317);
  static const surfaceSombre = Color(0xFF1C1F26);
  static const accentSombre = Color(0xFF8AB4FF);
  static const vert = Color(0xFF34C46A);

  // Voyant du temps réel.
  static const voyantOk = Color(0xFF2E9E57);
  static const voyantAttente = Color(0xFFE08A00);
  static const voyantErreur = Color(0xFFC62828);

  /// Une couleur par ligne, dans l'ordre alphabétique de leur nom (4 lignes en V1).
  static const lignes = [
    Color(0xFF1F4FD8),
    Color(0xFF7B3FC4),
    Color(0xFFD9480F),
    Color(0xFF0B8A6E),
    Color(0xFFB8860B),
    Color(0xFFC2185B),
  ];
}

ThemeData themeClient() {
  final schema = ColorScheme.fromSeed(
    seedColor: Couleurs.bleu,
    primary: Couleurs.bleu,
    surface: Couleurs.fondClair,
    onSurface: Couleurs.texteClair,
  );
  return ThemeData(
    colorScheme: schema,
    scaffoldBackgroundColor: Couleurs.fondClair,
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(56),
        textStyle: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
    ),
  );
}

/// Thème chauffeur : sombre, gros boutons (72 dp au moins, exigence de 5C / ENF-09).
ThemeData themeChauffeur() {
  final schema = ColorScheme.fromSeed(
    seedColor: Couleurs.accentSombre,
    brightness: Brightness.dark,
    primary: Couleurs.vert,
    onPrimary: Couleurs.fondSombre,
    secondary: Couleurs.accentSombre,
    surface: Couleurs.fondSombre,
    surfaceContainer: Couleurs.surfaceSombre,
  );
  return ThemeData(
    colorScheme: schema,
    scaffoldBackgroundColor: Couleurs.fondSombre,
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(72),
        textStyle: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Couleurs.surfaceSombre,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
    ),
  );
}
