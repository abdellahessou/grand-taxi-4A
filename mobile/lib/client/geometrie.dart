import 'dart:math' as math;

import 'package:latlong2/latlong.dart';

import '../modeles/ligne.dart';

/// Géométrie locale de l'app client (D1 b, D4). À l'échelle de Rabat (une dizaine de km),
/// une projection équirectangulaire autour du point suffit : l'erreur reste sous le mètre.
/// L'API refait ses propres calculs PostGIS ; ceux-ci ne servent qu'à l'affichage et au
/// choix du point de destination.

const _rayonTerreM = 6371008.8;

/// Distance en mètres entre deux points (haversine).
double distanceM(LatLng a, LatLng b) {
  final p1 = a.latitudeInRad, p2 = b.latitudeInRad;
  final dp = p2 - p1, dl = b.longitudeInRad - a.longitudeInRad;
  final h =
      math.pow(math.sin(dp / 2), 2) + math.cos(p1) * math.cos(p2) * math.pow(math.sin(dl / 2), 2);
  return 2 * _rayonTerreM * math.asin(math.min(1, math.sqrt(h)));
}

/// Point du tracé le plus proche d'un point donné.
class Projection {
  const Projection({required this.point, required this.abscisseM, required this.distanceM});

  /// Point sur le tracé.
  final LatLng point;

  /// Distance parcourue depuis le début du tracé jusqu'à [point].
  final double abscisseM;

  /// Distance entre le point d'origine et le tracé.
  final double distanceM;
}

/// Projette [p] sur la polyligne [trace] (segment par segment).
Projection projeter(LatLng p, List<LatLng> trace) {
  if (trace.length < 2) throw ArgumentError('Tracé de moins de deux points');
  final cosLat = math.cos(p.latitudeInRad);
  // Coordonnées planes en mètres autour de p.
  (double, double) plan(LatLng q) => (
    (q.longitudeInRad - p.longitudeInRad) * cosLat * _rayonTerreM,
    (q.latitudeInRad - p.latitudeInRad) * _rayonTerreM,
  );

  Projection? meilleure;
  var cumul = 0.0;
  for (var i = 0; i < trace.length - 1; i++) {
    final a = trace[i], b = trace[i + 1];
    final (ax, ay) = plan(a);
    final (bx, by) = plan(b);
    final dx = bx - ax, dy = by - ay;
    final long2 = dx * dx + dy * dy;
    final t = long2 == 0 ? 0.0 : (-(ax * dx + ay * dy) / long2).clamp(0.0, 1.0);
    final px = ax + t * dx, py = ay + t * dy;
    final d = math.sqrt(px * px + py * py);
    final longueur = math.sqrt(long2);
    if (meilleure == null || d < meilleure.distanceM) {
      meilleure = Projection(
        point: LatLng(
          a.latitude + t * (b.latitude - a.latitude),
          a.longitude + t * (b.longitude - a.longitude),
        ),
        abscisseM: cumul + t * longueur,
        distanceM: d,
      );
    }
    cumul += longueur;
  }
  return meilleure!;
}

/// Destination choisie par un appui long, ramenée sur un tracé.
class DestinationSurLigne {
  const DestinationSurLigne({required this.ligne, required this.projection});

  final LigneDetail ligne;
  final Projection projection;
}

/// D1 (b), règle validée : on garde les lignes qui passent à moins de [corridorM] du départ
/// et où la destination projetée se trouve après le départ ; parmi elles, la plus proche de
/// l'appui. Sans ligne de ce type, repli sur le tracé le plus proche, toutes lignes
/// confondues. Au-delà de [marcheMaxM] (RM-09, 6-C ; [corridorM] si absent) de tout tracé :
/// null (appui refusé).
///
/// 6-C (D1) : le résultat ne sert plus qu'à accepter l'appui et à le nommer. L'app envoie le
/// point touché tel quel ; l'API le projette sur la ligne de chaque taxi.
DestinationSurLigne? ramenerSurLigne({
  required LatLng appui,
  required LatLng? depart,
  required List<LigneDetail> lignes,
  required double corridorM,
  double? marcheMaxM,
}) {
  DestinationSurLigne? meilleure(Iterable<DestinationSurLigne> c) => c.isEmpty
      ? null
      : c.reduce((a, b) => a.projection.distanceM <= b.projection.distanceM ? a : b);

  final toutes = [
    for (final l in lignes)
      if (l.trace.length >= 2) DestinationSurLigne(ligne: l, projection: projeter(appui, l.trace)),
  ].where((d) => d.projection.distanceM <= (marcheMaxM ?? corridorM));

  if (depart != null) {
    final utiles = toutes.where((d) {
      final dep = projeter(depart, d.ligne.trace);
      return dep.distanceM <= corridorM && d.projection.abscisseM > dep.abscisseM;
    });
    final choix = meilleure(utiles);
    if (choix != null) return choix;
  }
  return meilleure(toutes);
}

/// Arrêt le plus proche (pour nommer le départ GPS ou un point de la carte), s'il est à
/// moins de [maxM].
Arret? arretLePlusProche(LatLng p, List<LigneDetail> lignes, {double maxM = 300}) {
  Arret? choix;
  var dMin = maxM;
  for (final l in lignes) {
    for (final a in l.arrets) {
      final d = distanceM(p, a.position);
      if (d <= dMin) {
        dMin = d;
        choix = a;
      }
    }
  }
  return choix;
}

/// Vitesse plancher de D4 : un taxi arrêté (feu, embouteillage) n'est pas « à l'infini ».
const vitessePlancherKmh = 15.0;

/// D4 (a) : temps avant la prise en charge, estimé le long du tracé. Null si le taxi est
/// déjà au point (ou au-delà).
Duration? estimerArrivee({
  required int abscisseTaxiM,
  required int abscissePecM,
  required double vitesseKmh,
}) {
  final resteM = abscissePecM - abscisseTaxiM;
  if (resteM <= 0) return null;
  final vitesseMs = math.max(vitesseKmh, vitessePlancherKmh) / 3.6;
  return Duration(seconds: (resteM / vitesseMs).round());
}
