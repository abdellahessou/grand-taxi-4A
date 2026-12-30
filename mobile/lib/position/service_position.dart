import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

/// Pourquoi la position du client n'est pas disponible.
enum RaisonSansPosition { serviceCoupe, permissionRefusee, permissionRefuseeDefinitivement, delai }

class PositionIndisponible implements Exception {
  const PositionIndisponible(this.raison);

  final RaisonSansPosition raison;

  @override
  String toString() => 'PositionIndisponible(${raison.name})';
}

/// ENF-12 (vie privée) : la position du client est lue seulement
/// - une fois, au moment d'une recherche ([positionActuelle]) ;
/// - en continu pendant une réservation active ([suivre]), pour afficher son point sur la
///   carte de suivi ; le flux s'arrête dès que plus personne ne l'écoute.
/// Jamais en arrière-plan : seule la permission « pendant l'utilisation » est demandée
/// (ACCESS_FINE_LOCATION et ACCESS_COARSE_LOCATION, pas ACCESS_BACKGROUND_LOCATION).
/// L'API ne reçoit la position que dans POST /recherches et POST /reservations.
abstract interface class ServicePosition {
  Future<LatLng> positionActuelle();

  Stream<LatLng> suivre();
}

class ServicePositionGeolocator implements ServicePosition {
  const ServicePositionGeolocator();

  Future<void> _autoriser() async {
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
  }

  @override
  Future<LatLng> positionActuelle() async {
    await _autoriser();
    try {
      final p = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 15),
        ),
      );
      return LatLng(p.latitude, p.longitude);
    } on TimeoutException {
      // Pas de point frais (intérieur, GPS froid) : le dernier point connu vaut mieux que rien.
      final d = await Geolocator.getLastKnownPosition();
      if (d == null) throw const PositionIndisponible(RaisonSansPosition.delai);
      return LatLng(d.latitude, d.longitude);
    }
  }

  @override
  Stream<LatLng> suivre() async* {
    await _autoriser();
    // 10 m : assez pour voir le client bouger, sans réveiller l'app à chaque mètre (batterie).
    yield* Geolocator.getPositionStream(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 10),
    ).map((p) => LatLng(p.latitude, p.longitude));
  }
}

final servicePositionProvider = Provider<ServicePosition>(
  (ref) => const ServicePositionGeolocator(),
);

/// Position du client pendant le suivi. autoDispose : quand l'écran de suivi se ferme
/// (réservation terminée, annulée…), l'abonnement GPS est coupé (ENF-12).
final positionClientProvider = StreamProvider.autoDispose<LatLng>(
  (ref) => ref.watch(servicePositionProvider).suivre(),
);

/// EF-85 : position du chauffeur pendant qu'il choisit sa ligne, avant le service. Un premier point
/// tout de suite, car à l'arrêt le flux peut ne rien donner, puis ses déplacements. Elle reste sur
/// le téléphone, et le GPS est coupé dès que la carte se ferme.
final positionAvantServiceProvider = StreamProvider.autoDispose<LatLng>((ref) async* {
  final service = ref.watch(servicePositionProvider);
  yield await service.positionActuelle();
  yield* service.suivre();
});
