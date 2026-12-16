import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../app/dependances.dart';
import '../modeles/json.dart';
import '../modeles/utilisateur.dart';
import '../reseau/erreurs.dart';
import '../reseau/intercepteur_jetons.dart';
import 'stockage_jetons.dart';

sealed class EtatSession {
  const EtatSession();
}

/// Lecture du stockage au démarrage.
class SessionChargement extends EtatSession {
  const SessionChargement();
}

class SessionDeconnectee extends EtatSession {
  const SessionDeconnectee({this.expiree = false});

  /// Vrai si l'API a refusé le refresh (expiré, révoqué, compte suspendu) : l'écran de
  /// connexion l'explique au lieu d'y revenir sans raison apparente.
  final bool expiree;
}

class SessionConnectee extends EtatSession {
  const SessionConnectee(this.utilisateur);

  final Utilisateur utilisateur;
}

/// Un compte se connecte dans l'app qui ne correspond pas à son rôle.
class MauvaiseApp implements Exception {
  const MauvaiseApp(this.role);

  final String role;
}

/// Tâches à faire avant la déconnexion, tant que la session est encore valable. Un module
/// s'y inscrit sans que la session dépende de lui (évite une dépendance circulaire).
final avantDeconnexionProvider = Provider<List<Future<void> Function()>>((ref) => []);

final sessionProvider = NotifierProvider<SessionNotifier, EtatSession>(SessionNotifier.new);

class SessionNotifier extends Notifier<EtatSession> {
  @override
  EtatSession build() {
    final jetons = ref.watch(gestionnaireJetonsProvider);
    final abonnement = jetons.sessionPerdue.listen(
      (_) => state = const SessionDeconnectee(expiree: true),
    );
    ref.onDispose(abonnement.cancel);
    unawaited(_restaurer());
    return const SessionChargement();
  }

  /// Au démarrage : une session enregistrée par une connexion précédente reprend telle
  /// quelle. Le jeton d'accès a peut-être expiré : la première requête le renouvellera.
  Future<void> _restaurer() async {
    final stockee = await ref.read(stockageJetonsProvider).lire();
    if (!ref.mounted) return;
    final role = ref.read(saveurProvider).role;
    state = stockee != null && stockee.utilisateur.role == role
        ? SessionConnectee(stockee.utilisateur)
        : const SessionDeconnectee();
  }

  /// POST /auth/connexion. Lève [ErreurApi] (identifiants faux, 429…) ou [MauvaiseApp].
  Future<void> connecter(String telephone, String motDePasse) async {
    final dio = ref.read(dioProvider);
    final Response<Object?> r;
    try {
      r = await dio.post<Object?>(
        '/auth/connexion',
        data: {'telephone': telephone.trim(), 'motDePasse': motDePasse},
        options: Options(extra: {sansJeton: true}),
      );
    } on DioException catch (e) {
      throw ErreurApi.depuis(e);
    }
    final corps = lireObjet(r.data);
    final utilisateur = Utilisateur.fromJson(lireObjet(corps['utilisateur'], 'utilisateur'));
    final jetons = Jetons.fromJson(lireObjet(corps['jetons'], 'jetons'));
    if (utilisateur.role != ref.read(saveurProvider).role) {
      // On ne garde pas une session inutilisable : le refresh est révoqué tout de suite.
      await _revoquer(dio, jetons.refresh);
      throw MauvaiseApp(utilisateur.role);
    }
    await ref
        .read(gestionnaireJetonsProvider)
        .definir(SessionStockee(jetons: jetons, utilisateur: utilisateur));
    state = SessionConnectee(utilisateur);
  }

  /// POST /auth/deconnexion puis oubli local. L'appel réseau peut échouer (hors ligne) :
  /// l'utilisateur est déconnecté quand même, le refresh expirera de lui-même.
  Future<void> deconnecter() async {
    // 5E : ce qui doit partir avec le jeton d'accès encore valable (jeton FCM, D6 a).
    for (final f in ref.read(avantDeconnexionProvider)) {
      await f();
    }
    final g = ref.read(gestionnaireJetonsProvider);
    final refresh = (await g.courants())?.refresh;
    if (refresh != null) await _revoquer(ref.read(dioProvider), refresh);
    await g.oublier();
    state = const SessionDeconnectee();
  }

  Future<void> _revoquer(Dio dio, String refresh) async {
    try {
      await dio.post<Object?>(
        '/auth/deconnexion',
        data: {'refreshToken': refresh},
        options: Options(extra: {sansJeton: true}),
      );
    } on DioException {
      // Sans effet pour l'utilisateur : voir deconnecter().
    }
  }
}
