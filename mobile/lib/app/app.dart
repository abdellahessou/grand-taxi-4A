import 'package:cupertino_ui/cupertino_ui.dart' show GlobalCupertinoLocalizations;
import 'package:material_ui/material_ui.dart';
import 'package:flutter_localizations/flutter_localizations.dart' show GlobalWidgetsLocalizations;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../auth/page_connexion.dart';
import '../auth/page_mot_de_passe.dart';
import '../auth/session.dart';
import '../chauffeur/page_demande.dart';
import '../chauffeur/page_en_route.dart';
import '../chauffeur/page_historique.dart';
import '../chauffeur/page_prise_en_charge.dart';
import '../chauffeur/page_profil.dart';
import '../chauffeur/page_service.dart';
import '../chauffeur/service_courant.dart';
import '../client/attente_taxi.dart';
import '../client/page_attente.dart';
import '../client/page_cherche.dart';
import '../client/page_confidentialite.dart';
import '../client/page_fin.dart';
import '../client/page_historique.dart';
import '../client/page_inscription.dart';
import '../client/page_places.dart';
import '../client/page_profil.dart';
import '../client/page_recherche.dart';
import '../client/page_suivi.dart';
import '../client/page_taxis.dart';
import '../client/parcours_recherche.dart';
import '../client/reservation_courante.dart';
import '../config/saveur.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/reservation.dart';
import '../notifications/enregistrement_push.dart';
import 'dependances.dart';
import '../client/widgets.dart';

/// Écrans imposés par l'état de la réservation du client (5B). Hors réservation active, ces
/// écrans ne sont pas accessibles.
const _ecransReservation = {'/attente', '/suivi', '/fin'};

/// 6-A : écrans ouverts sans session. L'inscription n'existe que dans l'app client (RM-19) ; la
/// confidentialité se lit aussi dans l'app chauffeur depuis 6-E.
const _ecransSansCompte = {'/inscription', '/confidentialite'};

String? _ecranImpose(EtatReservationCourante e) {
  final r = e.reservation;
  if (r == null) return null;
  if (r.etat == EtatReservation.demandee) return '/attente';
  if (r.etat.suivie) return '/suivi';
  if (r.etat == EtatReservation.terminee) return '/fin';
  return null;
}

/// Routes : /connexion tant qu'il n'y a pas de session, / ensuite. La redirection suit
/// l'état de la session : une perte de session ramène à /connexion où que l'on soit.
/// App client : la réservation courante choisit aussi l'écran (attente, suivi, fin), ce qui
/// ramène au bon écran après un redémarrage de l'app ou une reconnexion.
final routeurProvider = Provider<GoRouter>((ref) {
  final rafraichir = ValueNotifier<Object?>(ref.read(sessionProvider));
  ref.listen(sessionProvider, (_, s) => rafraichir.value = s);
  final client = ref.watch(saveurProvider) == Saveur.client;
  if (client) {
    ref.listen(reservationCouranteProvider, (_, e) => rafraichir.value = e);
    // EF-86 / EF-89 : client visible, ou proposition reçue.
    ref.listen(attenteTaxiProvider, (_, e) => rafraichir.value = e);
  } else {
    ref.listen(serviceCourantProvider, (_, e) => rafraichir.value = e);
  }
  final tuiles = ref.watch(tuilesActiveesProvider);
  final routeur = GoRouter(
    initialLocation: '/',
    refreshListenable: rafraichir,
    redirect: (context, etat) {
      final session = ref.read(sessionProvider);
      final lieu = etat.matchedLocation;
      // 6-A : inscription et confidentialité s'ouvrent sans compte.
      final versConnexion = lieu == '/connexion' || _ecransSansCompte.contains(lieu);
      return switch (session) {
        SessionChargement() => lieu == '/chargement' ? null : '/chargement',
        SessionDeconnectee() => versConnexion ? null : '/connexion',
        // RM-20 / EF-51 (D4 a) : avec un mot de passe temporaire, seul son changement.
        SessionConnectee(:final utilisateur) when utilisateur.motDePasseTemporaire =>
          lieu == '/mot-de-passe' ? null : '/mot-de-passe',
        SessionConnectee() when client => _redirectionClient(ref, etat.matchedLocation),
        SessionConnectee() => _redirectionChauffeur(ref, etat.matchedLocation),
      };
    },
    routes: [
      if (client)
        GoRoute(
          path: '/',
          builder: (_, _) => PageRecherche(tuiles: tuiles),
          routes: [
            GoRoute(path: 'taxis', builder: (_, _) => const PageTaxis()),
            GoRoute(path: 'places', builder: (_, _) => const PagePlaces()),
            GoRoute(
              path: 'profil',
              builder: (_, _) => const PageProfilClient(),
              routes: [GoRoute(path: 'mot-de-passe', builder: (_, _) => const PageMotDePasse())],
            ),
            GoRoute(
              path: 'historique',
              builder: (_, _) => const PageHistorique(),
              routes: [
                GoRoute(
                  path: ':id',
                  builder: (_, e) => PageDetailReservation(id: e.pathParameters['id']!),
                ),
              ],
            ),
          ],
        )
      else ...[
        GoRoute(
          path: '/',
          builder: (_, _) => const PageService(),
          // EF-56 à EF-58 (6-A), D8 a : sous l'écran 1, donc seulement hors service.
          routes: [
            GoRoute(
              path: 'profil',
              builder: (_, _) => const PageProfilChauffeur(),
              routes: [GoRoute(path: 'mot-de-passe', builder: (_, _) => const PageMotDePasse())],
            ),
            GoRoute(
              path: 'historique',
              builder: (_, _) => const PageHistoriqueChauffeur(),
              routes: [
                GoRoute(
                  path: ':id',
                  builder: (_, e) => PageDetailService(id: e.pathParameters['id']!),
                ),
              ],
            ),
          ],
        ),
        GoRoute(path: '/route', builder: (_, _) => const PageEnRoute()),
        GoRoute(path: '/demande', builder: (_, _) => const PageDemande()),
        GoRoute(path: '/prise-en-charge', builder: (_, _) => const PagePriseEnCharge()),
      ],
      if (client) ...[
        GoRoute(path: '/cherche', builder: (_, _) => const PageCherche()),
        GoRoute(path: '/attente', builder: (_, _) => const PageAttente()),
        GoRoute(
          path: '/suivi',
          builder: (_, _) => PageSuivi(tuiles: tuiles),
        ),
        GoRoute(path: '/fin', builder: (_, _) => const PageFin()),
        GoRoute(path: '/inscription', builder: (_, _) => const PageInscription()),
      ],
      GoRoute(path: '/confidentialite', builder: (_, _) => const PageConfidentialite()),
      GoRoute(path: '/mot-de-passe', builder: (_, _) => const PageMotDePasse(obligatoire: true)),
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

String? _redirectionClient(Ref ref, String lieu) {
  final e = ref.read(reservationCouranteProvider);
  if (!e.chargee) return lieu == '/chargement' ? null : '/chargement';
  final impose = _ecranImpose(e);
  if (impose != null) return lieu == impose ? null : impose;
  // Sans réservation : le client visible, ou qui a reçu une proposition, reste sur son écran.
  if (ref.read(attenteTaxiProvider).ouverte) return lieu == '/cherche' ? null : '/cherche';
  if (lieu == '/cherche') return '/';
  if (_ecransReservation.contains(lieu) ||
      lieu == '/connexion' ||
      lieu == '/chargement' ||
      lieu == '/mot-de-passe' ||
      lieu == '/inscription') {
    // Refusée ou expirée : retour à la liste des taxis, actualisée (EF-06).
    final finale = e.finale?.etat;
    final versListe =
        (finale == EtatReservation.refusee || finale == EtatReservation.expiree) &&
        ref.read(parcoursRechercheProvider).pretARechercher;
    return versListe ? '/taxis' : '/';
  }
  return null;
}

/// App chauffeur (5C) : l'écran est toujours imposé par l'état du service, comme chez le
/// client. Une demande passe devant tout (écran 3, son) ; puis le client à prendre en charge
/// (écran 4) ; sinon l'écran en route (2), ou le démarrage du service (1).
String? ecranChauffeur(EtatChauffeur e) {
  if (!e.charge) return '/chargement';
  if (e.service == null) return '/';
  if (e.demandes.isNotEmpty) return '/demande';
  if (e.aPrendre.isNotEmpty) return '/prise-en-charge';
  return '/route';
}

/// D8 a (6-A) : profil et historique, sous « / », ne s'ouvrent que hors service. La page de
/// confidentialité (6-E) suit la même règle : rien à lire au volant (ENF-09).
const _ecransHorsService = {'/profil', '/profil/mot-de-passe', '/historique', '/confidentialite'};

String? _redirectionChauffeur(Ref ref, String lieu) {
  final impose = ecranChauffeur(ref.read(serviceCourantProvider));
  final horsService = _ecransHorsService.contains(lieu) || lieu.startsWith('/historique/');
  if (impose == '/' && horsService) return null;
  return lieu == impose ? null : impose;
}

/// Faux dans les tests de widgets : la carte ne télécharge pas de tuiles.
final tuilesActiveesProvider = Provider<bool>((ref) => true);

/// Messages hors écran (fin d'une réservation pendant qu'on était ailleurs).
final messagerGlobal = GlobalKey<ScaffoldMessengerState>();

/// EF-06 : message affiché une fois quand une réservation sort par Refusée, Annulée,
/// Expirée ou client absent.
String messageFinale(AppLocalizations t, Reservation r) => switch (r.etat) {
  EtatReservation.refusee => t.finReservationRefusee,
  EtatReservation.expiree => t.finReservationExpiree,
  EtatReservation.nonPresentee => t.finReservationNonPresentee,
  _ when r.motifAnnulation == 'CLIENT' => t.finReservationAnnuleeClient,
  _ => t.finReservationAnnuleeAutre,
};

class GrandTaxiApp extends ConsumerWidget {
  const GrandTaxiApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final saveur = ref.watch(saveurProvider);
    // 5E : enregistrement du jeton FCM et ouverture depuis une notification.
    ref.watch(enregistrementPushProvider);
    if (saveur == Saveur.client) {
      ref.listen(reservationCouranteProvider, (avant, apres) {
        final f = apres.finale;
        if (f == null || f.id == avant?.finale?.id) return;
        final contexte = messagerGlobal.currentContext;
        if (contexte != null) {
          messagerGlobal.currentState?.remplacer(
            SnackBar(content: Text(messageFinale(AppLocalizations.of(contexte), f))),
          );
        }
        // La liste des taxis a changé pendant l'attente : on la relit.
        if (f.etat == EtatReservation.refusee || f.etat == EtatReservation.expiree) {
          ref.read(parcoursRechercheProvider.notifier).rechercher();
        }
      });
      // L'écran d'attente montre lui-même son message ; s'il se ferme, le message le suit.
      ref.listen(attenteTaxiProvider, (avant, apres) {
        final m = apres.message;
        final contexte = messagerGlobal.currentContext;
        if (m == null || m == avant?.message || apres.ouverte || contexte == null) return;
        messagerGlobal.currentState?.remplacer(
          SnackBar(content: Text(messageAttente(AppLocalizations.of(contexte), m))),
        );
      });
    }
    return MaterialApp.router(
      scaffoldMessengerKey: messagerGlobal,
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
