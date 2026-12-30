import 'package:flutter/foundation.dart' show listEquals;
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../app/app.dart' show tuilesActiveesProvider;
import '../carte/carte_lignes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/ligne.dart';

const _jauneTaxi = Color(0xFFFFC21A);

/// EF-85 : carte du chauffeur, avec le tracé de sa ligne, les arrêts et sa position.
///
/// - Avant le service ([apercu]) : la ligne entière, sans geste possible. La carte est posée dans
///   une page qui défile ; si elle prenait le doigt, on ne pourrait plus faire défiler la page.
/// - Pendant le service : centrée sur le taxi et déplacée avec lui, sans aucun geste (ENF-09).
///   S'il y a des clients en attente, elle montre le taxi et tous ces clients (EF-87).
///   Si le chauffeur la déplace à la main, elle ne bouge plus seule ; un bouton la recentre.
class CarteChauffeur extends ConsumerStatefulWidget {
  /// Clé tirée de la ligne : pour une autre ligne (choix, terminus), la carte est neuve et
  /// cadrée de nouveau.
  CarteChauffeur({
    required this.ligne,
    required this.position,
    this.apercu = false,
    this.clients = const [],
    this.couches = const [],
  }) : super(key: ValueKey('carte-${ligne.resume.id}'));

  final LigneDetail ligne;

  /// Dernier point GPS du taxi, null tant qu'il n'est pas connu.
  final LatLng? position;
  final bool apercu;

  /// Points de montée des clients en attente (EF-87) : la carte qui suit le taxi recule assez
  /// pour les montrer tous.
  final List<LatLng> clients;

  /// Couches en plus, au-dessus du taxi.
  final List<Widget> couches;

  @override
  ConsumerState<CarteChauffeur> createState() => _CarteChauffeurState();
}

class _CarteChauffeurState extends ConsumerState<CarteChauffeur> {
  static const _zoomEnRoute = 15.0;

  final _controleur = MapController();
  bool _prete = false;

  /// La carte suit le taxi.
  bool _suit = true;

  bool get _centree => !widget.apercu && widget.position != null;

  @override
  void didUpdateWidget(CarteChauffeur ancienne) {
    super.didUpdateWidget(ancienne);
    if (_prete &&
        _suit &&
        _centree &&
        (widget.position != ancienne.position || !listEquals(widget.clients, ancienne.clients))) {
      // Premier point GPS ou derniers clients partis : zoom de conduite ; ensuite, le zoom choisi
      // par le chauffeur est gardé.
      final zoom = ancienne.position == null || ancienne.clients.isNotEmpty
          ? _zoomEnRoute
          : _controleur.camera.zoom;
      // Après la construction : déplacer la carte demande à ses couches de se redessiner.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _suit && _centree) _cadrer(zoom);
      });
    }
  }

  void _cadrer(double zoom) {
    if (widget.clients.isEmpty) {
      _controleur.move(widget.position!, zoom);
      return;
    }
    _controleur.fitCamera(
      CameraFit.coordinates(
        coordinates: [widget.position!, ...widget.clients],
        // Un marqueur entier (64 px) reste dans la carte autour de chaque point.
        padding: const EdgeInsets.all(40),
        maxZoom: _zoomEnRoute,
        // Zoom entier : la carte ne change pas d'échelle à chaque mètre parcouru.
        forceIntegerZoomLevel: true,
      ),
    );
  }

  @override
  void dispose() {
    _controleur.dispose();
    super.dispose();
  }

  void _recentrer() {
    setState(() => _suit = true);
    if (_prete && _centree) _cadrer(_zoomEnRoute);
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final p = widget.position;
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: Stack(
        children: [
          CarteLignes(
            tuiles: ref.watch(tuilesActiveesProvider),
            legende: false,
            ligneSeule: widget.ligne.resume.nom,
            controleur: _controleur,
            interactive: !widget.apercu,
            centre: p ?? widget.ligne.trace.first,
            zoom: _zoomEnRoute,
            cadre: _centree ? null : LatLngBounds.fromPoints(widget.ligne.trace),
            surPrete: () {
              _prete = true;
              if (_centree && widget.clients.isNotEmpty) _cadrer(_zoomEnRoute);
            },
            surDeplacement: () {
              if (_suit) setState(() => _suit = false);
            },
            marqueurs: [if (p != null) marqueurMonTaxi(p)],
            couches: widget.couches,
          ),
          if (!_suit && _centree)
            Positioned(
              top: 8,
              right: 8,
              child: SizedBox.square(
                dimension: 64,
                child: IconButton.filled(
                  key: const Key('bouton-recentrer'),
                  tooltip: t.chRecentrer,
                  iconSize: 32,
                  onPressed: _recentrer,
                  icon: const Icon(Icons.my_location),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Position du chauffeur sur sa carte.
Marker marqueurMonTaxi(LatLng p) => Marker(
  key: const Key('mon-taxi'),
  point: p,
  width: 48,
  height: 48,
  rotate: true,
  child: Builder(
    builder: (context) => Semantics(
      container: true,
      excludeSemantics: true,
      label: AppLocalizations.of(context).chPointTaxi,
      child: Container(
        decoration: BoxDecoration(
          color: Colors.black87,
          shape: BoxShape.circle,
          border: Border.all(color: _jauneTaxi, width: 3),
        ),
        child: const Icon(Icons.local_taxi, size: 26, color: _jauneTaxi),
      ),
    ),
  ),
);
