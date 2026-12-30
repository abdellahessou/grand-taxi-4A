import 'dart:async';
import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../l10n/app_localizations.dart';
import '../reseau/erreurs.dart';
import 'parcours_recherche.dart';
import 'reservation_courante.dart';
import 'widgets.dart';

/// Nombre maximal de places d'un grand taxi (CHECK nb_places BETWEEN 1 AND 6 côté API).
const placesMax = 6;

/// Écran 3 (maquette Client_3_Places) : choix de 1 à 6 places, dans la limite des places
/// libres du taxi, puis POST /reservations.
class PagePlaces extends ConsumerStatefulWidget {
  const PagePlaces({super.key});

  @override
  ConsumerState<PagePlaces> createState() => _PagePlacesState();
}

class _PagePlacesState extends ConsumerState<PagePlaces> {
  int _nb = 1;
  bool _envoi = false;

  /// D5 (c) : une clé par demande, gardée si l'envoi est rejoué après une coupure réseau ;
  /// l'API renvoie alors la même réservation (200) au lieu d'en créer une deuxième.
  String _cle = const Uuid().v4();

  Future<void> _demander() async {
    final p = ref.read(parcoursRechercheProvider);
    final c = p.candidat, depart = p.depart, destination = p.destination;
    if (c == null || depart == null || destination == null) return;
    setState(() => _envoi = true);
    try {
      await ref
          .read(reservationCouranteProvider.notifier)
          .reserver(
            serviceId: c.serviceId,
            nbPlaces: _nb,
            priseEnCharge: depart,
            depose: destination.point,
            cle: _cle,
          );
      // La redirection du routeur ouvre l'écran d'attente.
    } catch (e) {
      final err = ErreurApi.depuis(e);
      if (!mounted) return;
      setState(() => _envoi = false);
      ScaffoldMessenger.of(context).remplacer(SnackBar(content: Text(err.message)));
      // Réseau : on garde la clé pour rejouer la même demande. Refus métier (409 places
      // prises entre-temps, 400…) : rien n'a été créé, nouvelle clé et liste actualisée.
      if (!err.reseau) {
        _cle = const Uuid().v4();
        if (err.statut == 409) {
          unawaited(ref.read(parcoursRechercheProvider.notifier).rechercher());
          context.pop();
        }
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final p = ref.watch(parcoursRechercheProvider);
    final c = p.candidat;
    if (c == null) return const Scaffold();
    final max = math.min(placesMax, c.placesLibres);
    final style = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: Text(t.placesTitre(c.numeroTaxi))),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(t.placesLigne(c.ligneNom, c.etaMin)),
            const SizedBox(height: 4),
            Text(t.placesPriseEnCharge(p.departArret?.nom ?? t.departPosition)),
            Text(t.placesDepose(p.destination?.nom ?? '')),
            const SizedBox(height: 24),
            Text(t.placesNombre(c.placesLibres), style: style.titleMedium),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                IconButton.filledTonal(
                  key: const Key('places-moins'),
                  iconSize: 36,
                  onPressed: _nb > 1 && !_envoi ? () => setState(() => _nb--) : null,
                  icon: const Icon(Icons.remove),
                ),
                SizedBox(
                  width: 96,
                  child: Text(
                    '$_nb',
                    key: const Key('places-nombre'),
                    textAlign: TextAlign.center,
                    style: style.displayMedium?.copyWith(fontWeight: FontWeight.w800),
                  ),
                ),
                IconButton.filledTonal(
                  key: const Key('places-plus'),
                  iconSize: 36,
                  onPressed: _nb < max && !_envoi ? () => setState(() => _nb++) : null,
                  icon: const Icon(Icons.add),
                ),
              ],
            ),
            const SizedBox(height: 24),
            if (_nb > 1) Text(t.placesToutOuRien(_nb)),
            const SizedBox(height: 8),
            Text(t.placesInfo, style: style.bodySmall),
            const SizedBox(height: 24),
            FilledButton(
              key: const Key('bouton-demander'),
              onPressed: _envoi ? null : _demander,
              child: _envoi
                  ? const SizedBox.square(
                      dimension: 22,
                      child: CircularProgressIndicator(strokeWidth: 2.5),
                    )
                  : Text(t.boutonDemander(_nb)),
            ),
          ],
        ),
      ),
    );
  }
}
