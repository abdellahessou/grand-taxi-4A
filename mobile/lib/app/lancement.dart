import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/saveur.dart';
import 'app.dart';
import 'dependances.dart';

/// Point de départ commun aux deux apps : seule la saveur change.
void lancer(Saveur saveur) {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    ProviderScope(
      overrides: [saveurProvider.overrideWithValue(saveur)],
      child: const GrandTaxiApp(),
    ),
  );
}
