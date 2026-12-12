import 'package:cupertino_ui/cupertino_ui.dart' show GlobalCupertinoLocalizations;
import 'package:material_ui/material_ui.dart';
import 'package:flutter_localizations/flutter_localizations.dart' show GlobalWidgetsLocalizations;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../auth/page_connexion.dart';
import '../auth/session.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import 'dependances.dart';
import 'page_accueil.dart';

/// Routes : /connexion tant qu'il n'y a pas de session, / ensuite. La redirection suit
/// l'état de la session : une perte de session ramène à /connexion où que l'on soit.
final routeurProvider = Provider<GoRouter>((ref) {
  final rafraichir = ValueNotifier<EtatSession>(ref.read(sessionProvider));
  ref.listen(sessionProvider, (_, s) => rafraichir.value = s);
  final tuiles = ref.watch(tuilesActiveesProvider);
  final routeur = GoRouter(
    initialLocation: '/',
    refreshListenable: rafraichir,
    redirect: (context, etat) {
      final session = ref.read(sessionProvider);
      final versConnexion = etat.matchedLocation == '/connexion';
      return switch (session) {
        SessionChargement() => etat.matchedLocation == '/chargement' ? null : '/chargement',
        SessionDeconnectee() => versConnexion ? null : '/connexion',
        SessionConnectee() => versConnexion || etat.matchedLocation == '/chargement' ? '/' : null,
      };
    },
    routes: [
      GoRoute(
        path: '/',
        builder: (_, _) => PageAccueil(tuiles: tuiles),
      ),
      GoRoute(path: '/connexion', builder: (_, _) => const PageConnexion()),
      GoRoute(
        path: '/chargement',
        builder: (_, _) => const Scaffold(body: Center(child: CircularProgressIndicator())),
      ),
    ],
  );
  ref.onDispose(() {
    routeur.dispose();
    rafraichir.dispose();
  });
  return routeur;
});

/// Faux dans les tests de widgets : la carte ne télécharge pas de tuiles.
final tuilesActiveesProvider = Provider<bool>((ref) => true);

class GrandTaxiApp extends ConsumerWidget {
  const GrandTaxiApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final saveur = ref.watch(saveurProvider);
    return MaterialApp.router(
      onGenerateTitle: (context) => saveur.themeSombre
          ? AppLocalizations.of(context).titreChauffeur
          : AppLocalizations.of(context).titreClient,
      debugShowCheckedModeBanner: false,
      theme: saveur.themeSombre ? themeChauffeur() : themeClient(),
      locale: const Locale('fr'),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      routerConfig: ref.watch(routeurProvider),
    );
  }
}
