import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../carte/marqueurs_ecartes.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/ligne.dart';
import '../modeles/reservation.dart';
import '../modeles/taxi_disponible.dart';
import '../reseau/erreurs.dart';
import 'client_depot.dart';
import 'page_places.dart' show placesMax;
import 'parcours_recherche.dart';
import 'reservation_courante.dart';
import 'taxis_disponibles.dart';
import 'widgets.dart';

/// Côté du marqueur d'un taxi : 48 px, zone de toucher minimale conseillée sur Android. Plus grand,
/// une flotte entière ne tiendrait pas sur l'écran d'un téléphone.
const tailleMarqueurTaxi = 48.0;

/// EF-84 : marqueur d'un taxi disponible, à la couleur de sa ligne, avec ses places libres.
MarqueurTactile marqueurTaxiDisponible({
  required TaxiDisponible taxi,
  required Color couleur,
  required bool choisi,
  required VoidCallback surAppui,
}) => MarqueurTactile(
  cle: Key('carte-taxi-${taxi.numeroTaxi}'),
  point: taxi.position,
  couleur: couleur,
  enfant: Builder(
    builder: (context) {
      final t = AppLocalizations.of(context);
      return Semantics(
        container: true,
        button: true,
        selected: choisi,
        excludeSemantics: true,
        label: t.carteTaxi(taxi.numeroTaxi, taxi.ligneNom, taxi.placesLibres),
        onTap: surAppui,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: surAppui,
          child: Opacity(
            opacity: taxi.nonAJour ? 0.5 : 1,
            child: Stack(
              alignment: Alignment.center,
              children: [
                Container(
                  width: choisi ? 44 : 38,
                  height: choisi ? 44 : 38,
                  decoration: BoxDecoration(
                    color: couleur,
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: choisi ? Couleurs.texteClair : Colors.white,
                      width: 3,
                    ),
                    boxShadow: const [BoxShadow(blurRadius: 4, color: Colors.black38)],
                  ),
                  child: const Icon(Icons.local_taxi, size: 20, color: Colors.white),
                ),
                Positioned(
                  top: 0,
                  right: 0,
                  child: Container(
                    width: 20,
                    height: 20,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      border: Border.all(color: couleur, width: 2),
                    ),
                    child: Text(
                      '${taxi.placesLibres}',
                      textScaler: TextScaler.noScaling,
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1,
                        fontWeight: FontWeight.w800,
                        color: Couleurs.texteClair,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    },
  ),
);

String _raison(AppLocalizations t, Blocage b, int placesLibres) => switch (b) {
  Blocage.sansPosition => t.blocageSansPosition,
  Blocage.nonAJour => t.blocageNonAJour,
  Blocage.horsCorridor => t.blocageHorsCorridor,
  Blocage.taxiALaStation => t.blocageStation,
  Blocage.dejaPasse => t.blocageDejaPasse,
  Blocage.aucunArret => t.blocageAucunArret,
  Blocage.placesInsuffisantes => t.blocagePlaces(placesLibres),
};

/// Fiche du taxi touché sur la carte : informations, places, arrêt de descente et demande. Elle
/// est posée sur l'écran de recherche (pas une fenêtre à part) : la carte reste visible au-dessus
/// et la liste des taxis continue d'être relue, donc la raison d'un blocage suit la situation.
class FicheTaxi extends ConsumerStatefulWidget {
  const FicheTaxi({super.key, required this.taxi, required this.ligne, required this.fermer});

  /// Null : le taxi n'est plus dans la liste (plein, parti, hors service).
  final TaxiDisponible? taxi;
  final LigneDetail? ligne;
  final VoidCallback fermer;

  @override
  ConsumerState<FicheTaxi> createState() => _FicheTaxiState();
}

class _FicheTaxiState extends ConsumerState<FicheTaxi> {
  int _nb = 1;

  /// Arrêt choisi ; null : le terminus.
  String? _arretId;
  bool _envoi = false;

  /// Dernier refus de l'API ou coupure réseau, écrit dans la fiche : un bandeau en bas de l'écran
  /// cacherait le bouton.
  String? _refus;

  /// Une clé par demande, gardée si l'envoi est rejoué après une coupure (D5c), comme sur
  /// l'écran du choix des places.
  String _cle = const Uuid().v4();

  Future<void> _demander(TaxiDisponible taxi, Arret arret) async {
    final depart = ref.read(parcoursRechercheProvider).depart;
    if (depart == null) return;
    // Lu avant l'envoi : la réponse change d'écran et cette fiche n'existe plus.
    final parcours = ref.read(parcoursRechercheProvider.notifier);
    setState(() {
      _envoi = true;
      _refus = null;
    });
    try {
      await ref
          .read(reservationCouranteProvider.notifier)
          .reserver(
            serviceId: taxi.serviceId,
            nbPlaces: _nb,
            priseEnCharge: depart,
            depose: arret.position,
            cle: _cle,
          );
      // Si le chauffeur refuse, le client retrouve la liste des taxis vers le même arrêt.
      parcours.choisirDestination(Lieu(arret.position, arret.nom));
      // La redirection du routeur ouvre l'écran d'attente.
    } catch (e) {
      final err = ErreurApi.depuis(e);
      if (!mounted) return;
      setState(() {
        _envoi = false;
        _refus = err.message;
      });
      // Refus de l'API : rien n'a été créé, la prochaine demande a sa propre clé.
      if (!err.reseau) {
        _cle = const Uuid().v4();
        await ref.read(taxisDisponiblesProvider.notifier).actualiser();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final style = Theme.of(context).textTheme;
    final taxi = widget.taxi;
    final ligne = widget.ligne;
    final depart = ref.watch(parcoursRechercheProvider.select((p) => p.depart));
    final parametres = ref.watch(parametresPublicsProvider).value ?? ParametresPublics.parDefaut;

    final Widget contenu;
    if (taxi == null || ligne == null) {
      contenu = Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: Text(t.ficheTaxiParti, key: const Key('fiche-raison')),
      );
    } else {
      final possible = possibiliteDemande(
        taxi: taxi,
        ligne: ligne,
        depart: depart,
        parametres: parametres,
        nbPlaces: _nb,
      );
      final arrets = possible.arrets;
      final arret = arrets.where((a) => a.id == _arretId).firstOrNull ?? arrets.lastOrNull;
      final raison = possible.blocage == null
          ? _refus
          : _raison(t, possible.blocage!, taxi.placesLibres);
      final note = taxi.note == null ? t.sansNote : t.noteChauffeur(noteFr(taxi.note!));
      contenu = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('${taxi.ligneNom} · $note'),
          Text(
            taxi.aLaStation
                ? '${t.fichePlacesLibres(taxi.placesLibres)} · ${t.ficheALaStation}'
                : t.fichePlacesLibres(taxi.placesLibres),
            style: style.titleMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
          if (possible.distanceTaxiM != null) Text(t.ficheDistance(possible.distanceTaxiM!)),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(child: Text(t.ficheNombrePlaces, style: style.titleSmall)),
              IconButton.filledTonal(
                key: const Key('fiche-moins'),
                onPressed: _nb > 1 && !_envoi ? () => setState(() => _nb--) : null,
                icon: const Icon(Icons.remove),
              ),
              SizedBox(
                width: 48,
                child: Text(
                  '$_nb',
                  key: const Key('fiche-places'),
                  textAlign: TextAlign.center,
                  style: style.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
                ),
              ),
              IconButton.filledTonal(
                key: const Key('fiche-plus'),
                onPressed: _nb < placesMax && !_envoi ? () => setState(() => _nb++) : null,
                icon: const Icon(Icons.add),
              ),
            ],
          ),
          if (arret != null)
            DropdownButton<String>(
              key: const Key('fiche-descente'),
              isExpanded: true,
              value: arret.id,
              onChanged: _envoi ? null : (id) => setState(() => _arretId = id),
              items: [
                for (final a in arrets)
                  DropdownMenuItem(value: a.id, child: Text(t.ficheDescente(a.nom))),
              ],
            ),
          Text(t.tarifIndicatif(dh(ligne.resume.tarifDh)), style: style.bodySmall),
          if (raison != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                raison,
                key: const Key('fiche-raison'),
                style: const TextStyle(color: Couleurs.voyantErreur, fontWeight: FontWeight.w600),
              ),
            ),
          const SizedBox(height: 12),
          FilledButton(
            key: const Key('fiche-demander'),
            onPressed: possible.blocage != null || arret == null || _envoi
                ? null
                : () => _demander(taxi, arret),
            child: _envoi
                ? const SizedBox.square(
                    dimension: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5),
                  )
                : Text(t.ficheDemander),
          ),
        ],
      );
    }

    return Material(
      key: const Key('fiche-taxi'),
      elevation: 12,
      color: Colors.white,
      borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      child: SafeArea(
        top: false,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.6),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 8, 12, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        taxi == null ? t.ficheTitre : t.taxiNumero(taxi.numeroTaxi),
                        style: style.titleLarge?.copyWith(fontWeight: FontWeight.w800),
                      ),
                    ),
                    IconButton(
                      key: const Key('fiche-fermer'),
                      tooltip: t.ficheFermer,
                      onPressed: widget.fermer,
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
                Padding(padding: const EdgeInsets.only(right: 8), child: contenu),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
