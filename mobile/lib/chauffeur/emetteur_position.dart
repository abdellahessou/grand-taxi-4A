import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

import '../modeles/reservation.dart';
import '../modeles/service_taxi.dart';
import '../position/service_position.dart';

/// Un point GPS du chauffeur.
class FixGps {
  const FixGps(this.position, this.vitesseKmh);

  final LatLng position;
  final double vitesseKmh;
}

/// D'où viennent les points GPS du chauffeur : une interface, pour les tests.
abstract interface class SourcePositionChauffeur {
  Stream<FixGps> suivre();
}

/// D2 a : geolocator 14.2.0 avec son service de premier plan Android. La position continue de
/// partir quand l'app passe en arrière-plan pendant le service, avec une notification
/// « En service » visible ; le service s'arrête dès que plus personne n'écoute le flux.
/// Seule la permission « pendant l'utilisation » est demandée, jamais l'arrière-plan.
class SourceGeolocator implements SourcePositionChauffeur {
  const SourceGeolocator({required this.titre, required this.texte});

  final String titre;
  final String texte;

  @override
  Stream<FixGps> suivre() async* {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw const PositionIndisponible(RaisonSansPosition.serviceCoupe);
    }
    var p = await Geolocator.checkPermission();
    if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
    if (p == LocationPermission.denied) {
      throw const PositionIndisponible(RaisonSansPosition.permissionRefusee);
    }
    if (p == LocationPermission.deniedForever) {
      throw const PositionIndisponible(RaisonSansPosition.permissionRefuseeDefinitivement);
    }
    final reglages = !kIsWeb && defaultTargetPlatform == TargetPlatform.android
        ? AndroidSettings(
            accuracy: LocationAccuracy.high,
            // Un point par seconde au plus : l'émetteur choisit ensuite la cadence d'envoi.
            intervalDuration: const Duration(seconds: 1),
            foregroundNotificationConfig: ForegroundNotificationConfig(
              notificationTitle: titre,
              notificationText: texte,
              enableWakeLock: true,
              setOngoing: true,
            ),
          )
        : const LocationSettings(accuracy: LocationAccuracy.high);
    yield* Geolocator.getPositionStream(locationSettings: reglages).map(
      // geolocator donne la vitesse en m/s, l'API l'attend en km/h ; -1 si inconnue.
      (x) => FixGps(LatLng(x.latitude, x.longitude), x.speed < 0 ? 0 : x.speed * 3.6),
    );
  }
}

typedef EnvoyerPosition = Future<Object?> Function(Map<String, Object?> position);

/// ENF-04 : envoie la position du chauffeur au serveur WebSocket, toutes les
/// [ParametresPublics.positionMouvementS] secondes en mouvement et toutes les
/// [ParametresPublics.positionArretS] secondes à l'arrêt (vitesse sous
/// [ParametresPublics.arretVitesseKmh]). Ces valeurs viennent de GET /parametres/publics (A6),
/// jamais écrites dans l'app.
///
/// - À l'arrêt, le GPS peut ne plus rien donner : le dernier point est renvoyé avec l'heure
///   courante, pour rester sous le seuil « non à jour » de 20 s (ENF-05).
/// - Sans connexion, [envoyer] renvoie null : rien n'est mis en file (une position périmée
///   n'a pas d'intérêt), le prochain tic réessaie avec le point le plus récent.
/// - Un tic par seconde suffit à tenir la cadence à 1 s près ; il ne réveille que l'app.
class EmetteurPosition {
  EmetteurPosition({
    required this.source,
    required this.envoyer,
    required this.parametres,
    this.maintenant = DateTime.now,
    this.tic = const Duration(seconds: 1),
  });

  final SourcePositionChauffeur source;
  final EnvoyerPosition envoyer;
  ParametresPublics parametres;
  final DateTime Function() maintenant;
  final Duration tic;

  /// Dernier point GPS et dernier accusé (abscisse sur la ligne), pour les écrans.
  final dernierFix = ValueNotifier<FixGps?>(null);
  final dernierAccuse = ValueNotifier<AccusePosition?>(null);

  /// Erreur de position (permission refusée, GPS coupé), affichée par l'écran.
  final erreur = ValueNotifier<Object?>(null);

  StreamSubscription<FixGps>? _abonnement;
  Timer? _minuterie;
  DateTime? _dernierEnvoi;
  bool _envoiEnCours = false;

  bool get actif => _abonnement != null;

  void demarrer() {
    if (actif) return;
    _abonnement = source.suivre().listen((f) {
      dernierFix.value = f;
      erreur.value = null;
      unawaited(verifier());
    }, onError: (Object e) => erreur.value = e);
    _minuterie = Timer.periodic(tic, (_) => unawaited(verifier()));
  }

  /// Cadence en vigueur pour le dernier point.
  Duration get cadence {
    final f = dernierFix.value;
    final enMouvement = f != null && f.vitesseKmh >= parametres.arretVitesseKmh;
    return Duration(
      seconds: enMouvement ? parametres.positionMouvementS : parametres.positionArretS,
    );
  }

  /// Envoie le dernier point si la cadence est échue. Public pour les tests.
  Future<void> verifier() async {
    final f = dernierFix.value;
    if (f == null || _envoiEnCours) return;
    final t = maintenant();
    if (_dernierEnvoi != null && t.difference(_dernierEnvoi!) < cadence) return;
    _envoiEnCours = true;
    try {
      final brut = await envoyer({
        'lat': f.position.latitude,
        'lon': f.position.longitude,
        'vitesse': double.parse(f.vitesseKmh.toStringAsFixed(1)),
        'horodatage': t.millisecondsSinceEpoch,
      });
      if (brut == null) return;
      _dernierEnvoi = t;
      final a = AccusePosition.depuis(brut);
      // Position ignorée (trop rapprochée) : l'accusé n'a pas d'abscisse, on garde l'ancien.
      if (a.ok && a.abscisseM != null) dernierAccuse.value = a;
    } finally {
      _envoiEnCours = false;
    }
  }

  void arreter() {
    _minuterie?.cancel();
    _minuterie = null;
    unawaited(_abonnement?.cancel());
    _abonnement = null;
    _dernierEnvoi = null;
  }

  void liberer() {
    arreter();
    dernierFix.dispose();
    dernierAccuse.dispose();
    erreur.dispose();
  }
}

final sourcePositionChauffeurProvider = Provider<SourcePositionChauffeur>(
  (ref) => const SourceGeolocator(
    titre: 'Grand Taxi · En service',
    texte: 'Votre position est envoyée aux clients de votre ligne.',
  ),
);
