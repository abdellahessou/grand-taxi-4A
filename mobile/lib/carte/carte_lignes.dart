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
  const CarteLignes({super.key, this.tuiles = true});

  /// Faux dans les tests de widgets : pas de téléchargement de tuiles.
  final bool tuiles;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final lignes = ref.watch(lignesProvider);
    final saveur = ref.watch(saveurProvider);
    final donnees = lignes.value ?? const <LigneDetail>[];

    return Stack(
      children: [
        FlutterMap(
          options: const MapOptions(initialCenter: centreRabat, initialZoom: 12.5),
          children: [
            if (tuiles)
              TileLayer(
                urlTemplate: urlTuilesOsm,
                userAgentPackageName: saveur.identifiantApplication,
                maxNativeZoom: 19,
              ),
            PolylineLayer(
              polylines: [
                for (final (i, l) in donnees.indexed)
                  Polyline(points: l.trace, strokeWidth: 5, color: couleurLigne(i)),
              ],
            ),
            MarkerLayer(
              markers: [
                for (final (i, l) in donnees.indexed)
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
              ],
            ),
            // SafeArea : la barre de gestes d'Android ne doit pas masquer l'attribution.
            SafeArea(child: SimpleAttributionLayer.singleLink(text: '© ${t.attributionOsm}')),
          ],
        ),
        if (donnees.isNotEmpty) Positioned(top: 8, left: 8, child: _Legende(donnees)),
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

  final List<LigneDetail> lignes;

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
          for (final (i, l) in lignes.indexed)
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
