import 'package:material_ui/material_ui.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../app/dependances.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/ligne.dart';
import '../reseau/erreurs.dart';
import 'lignes_depot.dart';

/// Centre de Rabat (Agdal) et zoom qui montre les 4 lignes.
const centreRabat = LatLng(33.995, -6.85);

/// D6 : tuiles publiques d'OpenStreetMap. Leur politique d'usage impose un User-Agent qui
/// identifie l'app (posé par flutter_map sur Android ; un navigateur ne permet pas de le
/// changer) et l'attribution visible « © OpenStreetMap contributors ».
const urlTuilesOsm = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

Color couleurLigne(int index) => Couleurs.lignes[index % Couleurs.lignes.length];

/// Carte de Rabat avec le tracé et les arrêts de chaque ligne active.
class CarteLignes extends ConsumerWidget {
  const CarteLignes({
    super.key,
    this.tuiles = true,
    this.legende = true,
    this.ligneSeule,
    this.marqueurs = const [],
    this.traits = const [],
    this.couches = const [],
    this.surAppuiLong,
    this.centre = centreRabat,
    this.zoom = 12.5,
    this.cadre,
    this.controleur,
    this.interactive = true,
    this.surPrete,
    this.surDeplacement,
  });

  /// Faux dans les tests de widgets : pas de téléchargement de tuiles.
  final bool tuiles;
  final bool legende;

  /// Nom de la seule ligne à dessiner (écran de suivi) ; null : toutes.
  final String? ligneSeule;

  /// Marqueurs ajoutés par l'écran (départ, destination, taxi, client…).
  final List<Marker> marqueurs;

  /// Traits ajoutés par l'écran, au-dessus des tracés (6-C : fin à pied du trajet croisé).
  final List<Polyline> traits;

  /// Couches ajoutées par-dessus les marqueurs (ex. MarqueursEcartes : taxis, clients).
  final List<Widget> couches;

  /// D1 (b) : appui long sur la carte.
  final void Function(LatLng point)? surAppuiLong;
  final LatLng centre;
  final double zoom;

  /// Zone à montrer en entier à l'ouverture, à la place de [centre] et [zoom].
  final LatLngBounds? cadre;
  final MapController? controleur;

  /// Faux : carte fixe, qui laisse le doigt faire défiler la page.
  final bool interactive;
  final VoidCallback? surPrete;

  /// La carte vient d'être déplacée à la main.
  final VoidCallback? surDeplacement;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final lignes = ref.watch(lignesProvider);
    final saveur = ref.watch(saveurProvider);
    final toutes = lignes.value ?? const <LigneDetail>[];
    // L'index d'origine garde la couleur de la ligne d'un écran à l'autre.
    final donnees = [
      for (final (i, l) in toutes.indexed)
        if (ligneSeule == null || l.resume.nom == ligneSeule) (i, l),
    ];

    return Stack(
      children: [
        FlutterMap(
          mapController: controleur,
          options: MapOptions(
            initialCenter: centre,
            initialZoom: zoom,
            initialCameraFit: cadre == null
                ? null
                : CameraFit.bounds(bounds: cadre!, padding: const EdgeInsets.all(28)),
            interactionOptions: InteractionOptions(
              flags: interactive ? InteractiveFlag.all : InteractiveFlag.none,
            ),
            onMapReady: surPrete,
            onPositionChanged: surDeplacement == null
                ? null
                : (_, aLaMain) {
                    if (aLaMain) surDeplacement!();
                  },
            onLongPress: surAppuiLong == null ? null : (_, p) => surAppuiLong!(p),
          ),
          children: [
            if (tuiles)
              TileLayer(
                urlTemplate: urlTuilesOsm,
                userAgentPackageName: saveur.identifiantApplication,
                maxNativeZoom: 19,
              ),
            PolylineLayer(
              polylines: [
                for (final (i, l) in donnees)
                  Polyline(points: l.trace, strokeWidth: 5, color: couleurLigne(i)),
                ...traits,
              ],
            ),
            MarkerLayer(
              markers: [
                for (final (i, l) in donnees)
                  for (final a in l.arrets)
                    Marker(
                      point: a.position,
                      width: 14,
                      height: 14,
                      child: Tooltip(
                        message: a.nom,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: Colors.white,
                            shape: BoxShape.circle,
                            border: Border.all(color: couleurLigne(i), width: 3),
                          ),
                        ),
                      ),
                    ),
                ...marqueurs,
              ],
            ),
            ...couches,
            // SafeArea : la barre de gestes d'Android ne doit pas masquer l'attribution.
            SafeArea(child: SimpleAttributionLayer.singleLink(text: '© ${t.attributionOsm}')),
          ],
        ),
        if (legende && donnees.isNotEmpty) Positioned(top: 8, left: 8, child: _Legende(donnees)),
        if (lignes.isLoading && donnees.isEmpty)
          Center(child: _Bandeau(child: Text(t.lignesChargement))),
        if (lignes.hasError && donnees.isEmpty)
          Center(
            child: _Bandeau(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(t.lignesErreur(ErreurApi.depuis(lignes.error!).message)),
                  const SizedBox(height: 8),
                  FilledButton(
                    onPressed: () => ref.invalidate(lignesProvider),
                    child: Text(t.reessayer),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _Legende extends StatelessWidget {
  const _Legende(this.lignes);

  final List<(int, LigneDetail)> lignes;

  @override
  Widget build(BuildContext context) {
    return _Bandeau(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            AppLocalizations.of(context).legendeLignes,
            style: Theme.of(context).textTheme.labelLarge,
          ),
          for (final (i, l) in lignes)
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(width: 18, height: 5, color: couleurLigne(i)),
                const SizedBox(width: 6),
                Text(l.resume.nom),
              ],
            ),
        ],
      ),
    );
  }
}

class _Bandeau extends StatelessWidget {
  const _Bandeau({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(padding: const EdgeInsets.all(12), child: child),
    );
  }
}
