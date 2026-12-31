import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../app/dependances.dart';
import '../auth/session.dart';
import '../chauffeur/appareil.dart';
import '../chauffeur/service_courant.dart';
import '../chauffeur/clients_attente.dart';
import '../client/attente_taxi.dart';
import '../client/reservation_courante.dart';
import '../config/saveur.dart';
import 'service_push.dart';

final servicePushProvider = Provider<ServicePush>((ref) => FirebasePush());

/// Partie 5E (D5 a, D6 a). Tant qu'une session est ouverte :
/// - le jeton FCM est envoyé à l'API (POST /appareils) après la connexion et à chaque
///   renouvellement ;
/// - une notification touchée relit l'état sur le serveur : le routeur ouvre alors l'écran de
///   la réservation ou de la proposition (client), ou de la demande (chauffeur).
/// À la déconnexion, [retirer] supprime le jeton côté API (DELETE /appareils/:jeton) avant
/// que le refresh token soit révoqué.
final enregistrementPushProvider = Provider<EnregistrementPush>((ref) {
  final e = EnregistrementPush(ref);
  final avant = ref.read(avantDeconnexionProvider)..add(e.retirer);
  ref.onDispose(() {
    avant.remove(e.retirer);
    unawaited(e._fermer());
  });
  ref.listen<EtatSession>(sessionProvider, (_, s) {
    if (s.active) unawaited(e._enregistrer());
  }, fireImmediately: true);
  return e;
});

class EnregistrementPush {
  EnregistrementPush(this._ref);

  final Ref _ref;
  String? _jeton;
  StreamSubscription<String>? _renouvellements;
  StreamSubscription<Map<String, String>>? _ouvertures;

  /// Jeton enregistré auprès de l'API pour la session courante (tests, démo).
  String? get jetonEnregistre => _jeton;

  Future<void> _enregistrer() async {
    final push = _ref.read(servicePushProvider);
    if (!await push.demarrer()) return;
    // Android 13+ : sans cette permission, les notifications n'apparaissent pas.
    await _ref.read(appareilProvider).demanderNotifications();
    _ouvertures ??= push.ouvertures.listen((_) => unawaited(_relire()));
    _renouvellements ??= push.jetonRenouvele.listen((j) => unawaited(_envoyer(j)));
    final j = await push.jeton();
    if (j != null) await _envoyer(j);
  }

  Future<void> _envoyer(String jeton) async {
    try {
      await _ref
          .read(dioProvider)
          .post<Object?>('/appareils', data: {'jetonFcm': jeton, 'plateforme': 'android'});
      _jeton = jeton;
    } on DioException catch (e) {
      // Hors ligne : la prochaine connexion ou le prochain renouvellement réessaiera.
      debugPrint('Jeton FCM non enregistré : ${e.message}');
    }
  }

  Future<void> _relire() async {
    if (!_ref.read(sessionProvider).active) return;
    if (_ref.read(saveurProvider) == Saveur.client) {
      await _ref.read(reservationCouranteProvider.notifier).recharger();
      await _ref.read(attenteTaxiProvider.notifier).recharger();
    } else {
      await _ref.read(serviceCourantProvider.notifier).recharger();
      await _ref.read(clientsAttenteProvider.notifier).recharger();
    }
  }

  /// Avant la déconnexion : l'API oublie ce téléphone pour ce compte, puis FCM oublie le jeton.
  /// Hors ligne, la déconnexion continue : le jeton sera réattribué au prochain compte qui se
  /// connecte sur ce téléphone (migration 009).
  Future<void> retirer() async {
    final jeton = _jeton;
    _jeton = null;
    // Sans await : l'annulation n'a rien à attendre, et la déconnexion ne doit pas en dépendre.
    final r = _renouvellements;
    _renouvellements = null;
    if (r != null) unawaited(r.cancel());
    if (jeton == null) return;
    try {
      await _ref.read(dioProvider).delete<Object?>('/appareils/${Uri.encodeComponent(jeton)}');
    } on DioException catch (e) {
      debugPrint('Jeton FCM non retiré : ${e.message}');
    }
    await _ref.read(servicePushProvider).oublierJeton();
  }

  Future<void> _fermer() async {
    await _renouvellements?.cancel();
    await _ouvertures?.cancel();
  }
}
