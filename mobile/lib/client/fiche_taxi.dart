import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../carte/distance.dart';
import '../carte/marqueurs_ecartes.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/candidat.dart';
import '../modeles/ligne.dart';
import '../modeles/reservation.dart';
import '../modeles/taxi_disponible.dart';
import '../reseau/erreurs.dart';
import 'client_depot.dart';
import 'geometrie.dart' show etaParTrace;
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
  // Le service, pas le numéro : deux taxis peuvent porter le même numéro, et deux marqueurs avec la
  // même clé font échouer toute la carte.
  cle: ValueKey(taxi.serviceId),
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
          key: Key('carte-taxi-${taxi.numeroTaxi}'),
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
  Blocage.parti => t.ficheTaxiParti,
  Blocage.sansReseau => t.blocageSansReseau,
  Blocage.complet => t.blocageComplet,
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

  /// Null : le taxi n'est plus dans la liste (hors service, en déviation, sans position). La fiche
  /// reste ouverte avec ce qu'elle savait de lui, et dit pourquoi il ne peut plus être demandé.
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

  /// Dernier taxi et dernière ligne connus : la fiche reste lisible si le taxi disparaît.
  TaxiDisponible? _taxi;
  LigneDetail? _ligne;

  /// Temps d'arrivée du taxi (s), null avant la première réponse.
  int? _etaS;
  int _lectures = 0;

  /// Le temps vient de la recherche (POST /recherches), donc du même calcul que la liste des taxis :
  /// OSRM, sinon le tracé à 20 km/h. Demandé à l'ouverture, puis toutes les trois lectures de la
  /// carte (15 s) : la position du client ne part pas plus souvent (ENF-12).
  static const _lecturesParEstimation = 3;

  @override
  void initState() {
    super.initState();
    _retenir();
    Future.microtask(_estimer);
  }

  @override
  void didUpdateWidget(FicheTaxi ancienne) {
    super.didUpdateWidget(ancienne);
    _retenir();
    if (identical(widget.taxi, ancienne.taxi)) return;
    if (++_lectures % _lecturesParEstimation == 0) Future.microtask(_estimer);
  }

  void _retenir() {
    _taxi = widget.taxi ?? _taxi;
    _ligne = widget.ligne ?? _ligne;
  }

  Future<void> _estimer() async {
    final taxi = widget.taxi;
    final ligne = widget.ligne;
    final depart = ref.read(parcoursRechercheProvider).depart;
    if (!mounted || taxi == null || ligne == null || depart == null) return;
    final possible = possibiliteDemande(
      taxi: taxi,
      ligne: ligne,
      depart: depart,
      parametres: ref.read(parametresPublicsProvider).value ?? ParametresPublics.parDefaut,
      nbPlaces: 1,
    );
    final distance = possible.distanceTaxiM;
    if (distance == null || possible.arrets.isEmpty) return;
    int? eta;
    if (possible.blocage == null) {
      try {
        final r = await ref
            .read(clientDepotProvider)
            .rechercher(position: depart, destination: possible.arrets.last.position);
        eta = r.candidats.where((c) => c.serviceId == taxi.serviceId).firstOrNull?.etaS;
      } catch (e) {
        debugPrint('[fiche] temps d\'arrivée non reçu : $e');
      }
    }
    if (mounted) setState(() => _etaS = eta ?? etaParTrace(distance));
  }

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
        await ref
            .read(taxisDisponiblesProvider.notifier)
            .actualiser(ouvert: widget.taxi?.serviceId);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final style = Theme.of(context).textTheme;
    final taxi = _taxi;
    final ligne = _ligne;
    final parti = widget.taxi == null;
    final depart = ref.watch(parcoursRechercheProvider.select((p) => p.depart));
    // Fiche ouverte avant la fin de la localisation : le temps est demandé dès que la position arrive.
    ref.listen(parcoursRechercheProvider.select((p) => p.depart), (avant, apres) {
      if (avant == null && apres != null) _estimer();
    });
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
      final blocage = !parti
          ? possible.blocage
          : ref.read(taxisDisponiblesProvider.notifier).coupure
          ? Blocage.sansReseau
          : Blocage.parti;
      final raison = blocage == null ? _refus : _raison(t, blocage, taxi.placesLibres);
      final note = taxi.note == null ? t.sansNote : t.noteChauffeur(noteFr(taxi.note!));
      contenu = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('${taxi.ligneNom} · $note'),
          // Taxi disparu : ses places et sa distance ne veulent plus rien dire.
          if (!parti)
            Text(
              taxi.aLaStation
                  ? '${t.fichePlacesLibres(taxi.placesLibres)} · ${t.ficheALaStation}'
                  : t.fichePlacesLibres(taxi.placesLibres),
              style: style.titleMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
          if (!parti && possible.distanceTaxiM != null)
            Text(
              _etaS == null
                  ? t.ficheDistance(distanceLisible(possible.distanceTaxiM!))
                  : t.ficheDistanceTemps(
                      distanceLisible(possible.distanceTaxiM!),
                      minutesAttente(_etaS!),
                    ),
              key: const Key('fiche-distance'),
            ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(child: Text(t.ficheNombrePlaces, style: style.titleSmall)),
              IconButton.filledTonal(
                key: const Key('fiche-moins'),
                onPressed: !parti && _nb > 1 && !_envoi ? () => setState(() => _nb--) : null,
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
                // RM-05 : jamais plus que les places libres du taxi.
                onPressed: !parti && _nb < math.min(placesMax, taxi.placesLibres) && !_envoi
                    ? () => setState(() => _nb++)
                    : null,
                icon: const Icon(Icons.add),
              ),
            ],
          ),
          if (arret != null)
            DropdownButton<String>(
              key: const Key('fiche-descente'),
              isExpanded: true,
              value: arret.id,
              onChanged: _envoi || parti ? null : (id) => setState(() => _arretId = id),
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
            onPressed: blocage != null || arret == null || _envoi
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
