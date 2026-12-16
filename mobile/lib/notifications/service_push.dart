import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

/// Partie 5E (D1 a à D6 a) : ce que l'app attend de Firebase Cloud Messaging. Les tests
/// utilisent une doublure ; hors Android (web en développement, tests), [AucunPush].
abstract interface class ServicePush {
  /// Initialise Firebase. Faux si les notifications ne sont pas disponibles : web, ou APK
  /// construit sans google-services.json (un clone sans fichiers Firebase).
  Future<bool> demarrer();

  /// Jeton FCM de ce téléphone, ou null s'il n'est pas (encore) disponible.
  Future<String?> jeton();

  /// Nouveau jeton attribué par FCM (réinstallation, rotation) : à renvoyer à l'API.
  Stream<String> get jetonRenouvele;

  /// Données d'une notification que l'utilisateur a touchée (au démarrage ou en arrière-plan).
  Stream<Map<String, String>> get ouvertures;

  /// Déconnexion : FCM oublie le jeton ; le prochain compte en recevra un autre.
  Future<void> oublierJeton();
}

class AucunPush implements ServicePush {
  const AucunPush();

  @override
  Future<bool> demarrer() async => false;

  @override
  Future<String?> jeton() async => null;

  @override
  Stream<String> get jetonRenouvele => const Stream.empty();

  @override
  Stream<Map<String, String>> get ouvertures => const Stream.empty();

  @override
  Future<void> oublierJeton() async {}
}

/// ENF-07 : heure de réception, lue par scripts/demo/mesurer-enf07.ps1 dans adb logcat.
void journaliserReception(RemoteMessage m) {
  final id = m.data['reservationId'];
  if (id == null) return;
  debugPrint(
    'ENF07 reservationId=$id etat=${m.data['etat']} '
    'recu=${DateTime.now().millisecondsSinceEpoch}',
  );
}

/// Appelé par FCM dans un isolat à part quand l'app est en arrière-plan ou fermée. Android
/// affiche déjà la notification (D3 a) : on ne fait que noter l'heure de réception.
@pragma('vm:entry-point')
Future<void> surMessageArrierePlan(RemoteMessage m) async => journaliserReception(m);

class FirebasePush implements ServicePush {
  final _ouvertures = StreamController<Map<String, String>>.broadcast();
  bool _demarre = false;

  bool get _android => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  @override
  Future<bool> demarrer() async {
    if (_demarre) return true;
    if (!_android) return false;
    try {
      // Lit les valeurs générées depuis google-services.json par le plugin Gradle. Sans ce
      // fichier, l'initialisation échoue : l'app marche, sans notifications.
      await Firebase.initializeApp();
    } catch (e) {
      debugPrint('Notifications indisponibles (google-services.json absent ?) : $e');
      return false;
    }
    FirebaseMessaging.onBackgroundMessage(surMessageArrierePlan);
    // App ouverte : rien ne s'affiche (D3 a), le WebSocket et les alertes de 5C s'en chargent.
    FirebaseMessaging.onMessage.listen(journaliserReception);
    FirebaseMessaging.onMessageOpenedApp.listen((m) => _ouvertures.add(m.data.cast()));
    final initial = await FirebaseMessaging.instance.getInitialMessage();
    if (initial != null) {
      // Le flux est diffusé : on laisse aux abonnés le temps de s'inscrire.
      scheduleMicrotask(() => _ouvertures.add(initial.data.cast()));
    }
    _demarre = true;
    return true;
  }

  @override
  Future<String?> jeton() async {
    if (!_demarre) return null;
    try {
      // firebase_messaging 17 marque l'API des jetons comme dépréciée au profit de register()
      // (identifiant d'installation, FID). Sur Android, l'enregistrement par FID est désactivé
      // par défaut et l'activer coupe getToken : on garde le jeton FCM, que l'API connaît
      // (appareil_notification.jeton_fcm). Passage au FID possible plus tard.
      // ignore: deprecated_member_use
      return await FirebaseMessaging.instance.getToken();
    } catch (e) {
      debugPrint('Jeton FCM indisponible : $e');
      return null;
    }
  }

  @override
  Stream<String> get jetonRenouvele =>
      // ignore: deprecated_member_use
      _demarre ? FirebaseMessaging.instance.onTokenRefresh : const Stream.empty();

  @override
  Stream<Map<String, String>> get ouvertures => _ouvertures.stream;

  @override
  Future<void> oublierJeton() async {
    if (!_demarre) return;
    try {
      // ignore: deprecated_member_use
      await FirebaseMessaging.instance.deleteToken();
    } catch (_) {
      // Hors ligne : le jeton reste chez FCM, mais l'API ne l'a plus.
    }
  }
}
