import 'dart:math' as math;

import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

/// Marqueur à toucher, posé par [MarqueursEcartes].
class MarqueurTactile {
  const MarqueurTactile({
    required this.cle,
    required this.point,
    required this.couleur,
    required this.enfant,
  });

  final Key cle;

  /// Vraie position sur la carte.
  final LatLng point;

  /// Couleur du trait qui relie un marqueur écarté à sa vraie position.
  final Color couleur;
  final Widget enfant;
}

/// Positions à l'écran de marqueurs qui ne se recouvrent pas. Un point libre garde sa place ;
/// un point trop proche d'un marqueur déjà posé va sur la place libre la plus proche, cherchée
/// sur des cercles de plus en plus grands autour de lui. L'ordre de [points] décide qui garde sa
/// place : le donner stable évite que les marqueurs changent de place à chaque mise à jour.
/// Les points [reserves] (la position de l'utilisateur) ne sont jamais recouverts. Une place hors
/// de [cadre] n'est prise que si le point y est déjà.
List<Offset> ecarter(
  List<Offset> points, {
  required double ecart,
  List<Offset> reserves = const [],
  Rect? cadre,
}) {
  final poses = [...reserves];
  bool libre(Offset o) => poses.every((p) => (p - o).distance >= ecart - 0.01);
  for (final p in points) {
    poses.add(libre(p) ? p : _placeProche(p, ecart, libre, cadre));
  }
  return poses.sublist(reserves.length);
}

Offset _placeProche(Offset p, double ecart, bool Function(Offset) libre, Rect? cadre) {
  const directions = 16;
  final limite = cadre != null && cadre.contains(p) ? cadre : null;
  // Un quart de [ecart] entre deux cercles : assez fin pour rester près de la vraie position.
  for (var cercle = 1; cercle <= 80; cercle++) {
    for (var i = 0; i < directions; i++) {
      final angle = -math.pi / 2 + 2 * math.pi * i / directions;
      final o = p + Offset(math.cos(angle), math.sin(angle)) * (ecart / 4 * cercle);
      if ((limite == null || limite.contains(o)) && libre(o)) return o;
    }
  }
  return p;
}

/// Couche de marqueurs à toucher. Des taxis (ou des clients) au même endroit se recouvriraient et
/// un seul resterait accessible : ils sont écartés à l'écran, et un trait fin rejoint leur vraie
/// position. Tout est recalculé quand la carte bouge ou change d'échelle.
class MarqueursEcartes extends StatelessWidget {
  const MarqueursEcartes({
    super.key,
    required this.marqueurs,
    required this.taille,
    this.reserves = const [],
  });

  final List<MarqueurTactile> marqueurs;

  /// Côté de la zone de toucher, en pixels logiques.
  final double taille;

  /// Points à laisser visibles, comme la position de l'utilisateur.
  final List<LatLng> reserves;

  @override
  Widget build(BuildContext context) {
    final camera = MapCamera.of(context);
    final vrais = [for (final m in marqueurs) camera.latLngToScreenOffset(m.point)];
    final poses = ecarter(
      vrais,
      ecart: taille,
      reserves: [for (final p in reserves) camera.latLngToScreenOffset(p)],
      cadre: (Offset.zero & camera.nonRotatedSize).deflate(taille / 2),
    );
    final points = [
      for (final (i, m) in marqueurs.indexed)
        poses[i] == vrais[i] ? m.point : camera.screenOffsetToLatLng(poses[i]),
    ];
    return Stack(
      children: [
        PolylineLayer(
          polylines: [
            for (final (i, m) in marqueurs.indexed)
              if (poses[i] != vrais[i])
                Polyline(points: [m.point, points[i]], strokeWidth: 2, color: m.couleur),
          ],
        ),
        MarkerLayer(
          rotate: true,
          markers: [
            for (final (i, m) in marqueurs.indexed)
              Marker(key: m.cle, point: points[i], width: taille, height: taille, child: m.enfant),
          ],
        ),
      ],
    );
  }
}
