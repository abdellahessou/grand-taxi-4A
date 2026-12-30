import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../app/dependances.dart';
import '../auth/session.dart';
import '../carte/lignes_depot.dart';
import '../config/saveur.dart';
import '../modeles/json.dart';
import '../modeles/ligne.dart';
import '../modeles/reservation.dart';
import '../modeles/service_taxi.dart';
import '../temps_reel/client_temps_reel.dart';
import '../temps_reel/temps_reel_providers.dart';
import 'alertes_sonores.dart';
import 'appareil.dart';
import 'chauffeur_depot.dart';
import 'emetteur_position.dart';
import 'file_actions.dart';

/// État de l'app chauffeur, source de vérité de tous ses écrans.
@immutable
class EtatChauffeur {
  const EtatChauffeur({
    this.charge = false,
    this.service,
    this.reservations = const [],
    this.parametres = ParametresPublics.parDefaut,
    this.lignes = const [],
    this.abscisseM,
    this.fix,
    this.receptions = const {},
    this.absentPossibleLe = const {},
    this.deposesEnAttente = const [],
    this.ligneInverse,
    this.enDeviation = false,
  });

  /// Vrai après la première lecture du service et des réservations.
  final bool charge;
  final ServiceTaxi? service;

  /// Réservations actives du service (DEMANDEE, ACCEPTEE, EN_APPROCHE, A_BORD).
  final List<Reservation> reservations;
  final ParametresPublics parametres;
  final List<LigneDetail> lignes;

  /// Abscisse du taxi sur sa ligne, d'après le dernier accusé de position.
  final int? abscisseM;
  final FixGps? fix;

  /// Heure locale de réception de chaque demande : départ du compte à rebours (D2).
  final Map<String, DateTime> receptions;

  /// RM-07 : à partir de quand ABSENT est possible (événement « attente » du serveur).
  final Map<String, DateTime> absentPossibleLe;

  /// D5 a : DÉPOSÉ confirmés hors ligne, en attente du réseau.
  final List<String> deposesEnAttente;

  /// RM-13 : ligne du sens inverse proposée juste après le terminus (D6 a).
  final LigneDetail? ligneInverse;

  /// RM-16 (6-C) : le serveur a déclaré le taxi en déviation (accusé de position ou événement
  /// « deviation ») ; bandeau visuel, aucun geste demandé (ENF-09).
  final bool enDeviation;

  LigneDetail? get ligne {
    final id = service?.ligneId;
    for (final l in lignes) {
      if (l.resume.id == id) return l;
    }
    return null;
  }

  /// Demandes à traiter, la plus ancienne d'abord (écran 3).
  List<Reservation> get demandes =>
      reservations.where((r) => r.etat == EtatReservation.demandee).toList()
        ..sort((a, b) => a.demandeeLe.compareTo(b.demandeeLe));

  /// Clients acceptés à prendre en charge, le plus proche le long de la ligne d'abord.
  List<Reservation> get aPrendre =>
      reservations
          .where((r) => r.etat == EtatReservation.acceptee || r.etat == EtatReservation.enApproche)
          .toList()
        ..sort((a, b) => a.abscissePecM.compareTo(b.abscissePecM));

  /// Clients à bord, la prochaine dépose d'abord.
  List<Reservation> get aBord =>
      reservations.where((r) => r.etat == EtatReservation.aBord).toList()
        ..sort((a, b) => a.abscisseDeposeM.compareTo(b.abscisseDeposeM));

  /// Le taxi roule (au-dessus du seuil arret_vitesse_kmh de l'API).
  bool get enMouvement => (fix?.vitesseKmh ?? 0) >= parametres.arretVitesseKmh;

  /// Distance restante jusqu'à la fin du tracé, si l'abscisse est connue.
  int? get resteM {
    final l = ligne;
    if (l == null || abscisseM == null) return null;
    return l.resume.longueurM - abscisseM!;
  }

  /// D6 a : le bouton du terminus n'apparaît qu'à terminus_distance_m de la fin.
  bool get presDuTerminus => resteM != null && resteM! <= parametres.terminusDistanceM;

  EtatChauffeur copier({
    bool? charge,
    ServiceTaxi? service,
    bool sansService = false,
    List<Reservation>? reservations,
    ParametresPublics? parametres,
    List<LigneDetail>? lignes,
    int? abscisseM,
    FixGps? fix,
    Map<String, DateTime>? receptions,
    Map<String, DateTime>? absentPossibleLe,
    List<String>? deposesEnAttente,
    LigneDetail? ligneInverse,
    bool sansLigneInverse = false,
    bool? enDeviation,
  }) => EtatChauffeur(
    charge: charge ?? this.charge,
    service: sansService ? null : (service ?? this.service),
    reservations: reservations ?? this.reservations,
    parametres: parametres ?? this.parametres,
    lignes: lignes ?? this.lignes,
    abscisseM: sansService ? null : (abscisseM ?? this.abscisseM),
    fix: fix ?? this.fix,
    receptions: receptions ?? this.receptions,
    absentPossibleLe: absentPossibleLe ?? this.absentPossibleLe,
    deposesEnAttente: deposesEnAttente ?? this.deposesEnAttente,
    ligneInverse: sansLigneInverse ? null : (ligneInverse ?? this.ligneInverse),
    enDeviation: sansService ? false : (enDeviation ?? this.enDeviation),
  );
}

/// RM-13 : ligne du sens inverse, « A → B » devient « B → A ».
LigneDetail? ligneDuSensInverse(LigneDetail ligne, List<LigneDetail> lignes) {
  final morceaux = ligne.resume.nom.split(' → ');
  if (morceaux.length != 2) return null;
  final nom = '${morceaux[1]} → ${morceaux[0]}';
  for (final l in lignes) {
    if (l.resume.nom == nom) return l;
  }
  return null;
}

/// Arrêt le plus proche d'une abscisse le long de la ligne (« Rond-point Souissi »).
String? arretProche(LigneDetail? ligne, int abscisseM) {
  if (ligne == null) return null;
  Arret? meilleur;
  for (final a in ligne.arrets) {
    if (a.abscisseM == null) continue;
    if (meilleur == null ||
        (a.abscisseM! - abscisseM).abs() < (meilleur.abscisseM! - abscisseM).abs()) {
      meilleur = a;
    }
  }
  return meilleur?.nom;
}

/// Service du chauffeur, réservations, position et alertes.
///
/// - Au démarrage et à chaque reconnexion du temps réel : relit le service et les
///   réservations (des événements ont pu se perdre pendant la coupure), puis rejoue les
///   DÉPOSÉ en attente (D5 a).
/// - Événements socket : « demande » (son), « reservation » (son si le client annule ou si
///   la demande expire), « attente » (son au point, puis son quand ABSENT devient possible).
/// - Pendant le service : émetteur de position (ENF-04) et écran allumé (D4).
class ServiceCourantNotifier extends Notifier<EtatChauffeur> {
  ChauffeurDepot get _depot => ref.read(chauffeurDepotProvider);
  AlertesSonores get _sons => ref.read(alertesSonoresProvider);

  /// Horloge, remplacée dans les tests.
  static DateTime Function() maintenant = DateTime.now;

  EmetteurPosition? _emetteur;

  /// Change à chaque ouverture ou fin de service (et de session). Une requête note sa valeur au
  /// départ ; si elle a changé quand la réponse arrive, celle-ci parle d'un service passé et ne
  /// doit pas remplacer l'état (défaut n° 15 : l'écran « En service » se rouvrait).
  int _generation = 0;
  final _minuteries = <String, Timer>{};

  @override
  EtatChauffeur build() {
    _generation++;
    final chauffeur = ref.watch(saveurProvider) == Saveur.chauffeur;
    final connecte = ref.watch(sessionProvider.select((s) => s.active));
    if (!chauffeur || !connecte) return const EtatChauffeur(charge: true);

    final tempsReel = ref.watch(tempsReelProvider);
    if (tempsReel != null) {
      _ecouter(tempsReel);
      _emetteur = EmetteurPosition(
        source: ref.watch(sourcePositionChauffeurProvider),
        envoyer: (p) => tempsReel.emettre('position', p),
        parametres: ParametresPublics.parDefaut,
        maintenant: () => maintenant(),
      );
      _emetteur!.dernierAccuse.addListener(_surAccuse);
      _emetteur!.dernierFix.addListener(_surFix);
    }
    final appareil = ref.read(appareilProvider);
    ref.onDispose(() {
      _emetteur?.liberer();
      _emetteur = null;
      for (final m in _minuteries.values) {
        m.cancel();
      }
      _minuteries.clear();
      unawaited(appareil.ecranAllume(false));
    });
    Future.microtask(recharger);
    return const EtatChauffeur();
  }

  EmetteurPosition? get emetteur => _emetteur;

  void _ecouter(ClientTempsReel tempsReel) {
    final abonnements = <StreamSubscription<Object?>>[
      tempsReel.evenement('demande').listen((d) => _surEvenement(d, _surDemande)),
      tempsReel.evenement('reservation').listen((d) => _surEvenement(d, _surReservation)),
      tempsReel.evenement('attente').listen((d) => _surEvenement(d, _surAttente)),
      tempsReel.evenement('deviation').listen((d) => _surEvenement(d, _surDeviation)),
    ];
    var precedent = tempsReel.etat.value;
    void surEtat() {
      final e = tempsReel.etat.value;
      if (e == EtatTempsReel.connecte && precedent != EtatTempsReel.connecte) {
        unawaited(recharger());
      }
      precedent = e;
    }

    tempsReel.etat.addListener(surEtat);
    ref.onDispose(() {
      for (final a in abonnements) {
        a.cancel();
      }
      tempsReel.etat.removeListener(surEtat);
    });
  }

  void _surEvenement(Object? donnees, void Function(Json) traiter) {
    if (!ref.mounted) return;
    try {
      traiter(lireObjet(donnees, 'événement'));
    } on FormatException catch (e) {
      debugPrint('[chauffeur] événement ignoré : $e');
    }
  }

  void _surDemande(Json json) {
    final r = Reservation.fromJson(json);
    if (r.serviceId != state.service?.id) return;
    _remplacer(r);
    unawaited(_sons.jouer(Alerte.demande));
    unawaited(relireService());
  }

  void _surReservation(Json json) {
    final r = Reservation.fromJson(json);
    if (r.serviceId != state.service?.id) return;
    final avant = state.reservations.where((x) => x.id == r.id).firstOrNull;
    _remplacer(r);
    // Le client annule, ou la demande expire : seul le son prévient le chauffeur qui roule.
    final perdue =
        r.etat == EtatReservation.expiree ||
        (r.etat == EtatReservation.annulee && r.motifAnnulation != 'CHAUFFEUR');
    if (avant != null && perdue) unawaited(_sons.jouer(Alerte.annulee));
    unawaited(relireService());
  }

  void _surAttente(Json json) {
    final id = json['reservationId'];
    final dans = json['absentPossibleDansS'];
    if (id is! String || dans is! num) return;
    final le = maintenant().add(Duration(seconds: dans.toInt()));
    // 6-D : à chaque reconnexion, le serveur renvoie l'attente avec le temps qui reste. L'heure
    // est corrigée, mais le son « client au point » ne sert qu'à la première annonce.
    final dejaAnnoncee = state.absentPossibleLe.containsKey(id);
    state = state.copier(absentPossibleLe: {...state.absentPossibleLe, id: le});
    if (!dejaAnnoncee) unawaited(_sons.jouer(Alerte.clientAuPoint));
    _minuteries[id]?.cancel();
    _minuteries[id] = Timer(Duration(seconds: dans.toInt()), () {
      final encore = state.aPrendre.any((r) => r.id == id);
      if (ref.mounted && encore) unawaited(_sons.jouer(Alerte.absentPossible));
    });
  }

  /// Nouvelle version d'une réservation : remplace l'ancienne, ou la retire si elle est finie.
  void _remplacer(Reservation r) {
    final autres = state.reservations.where((x) => x.id != r.id);
    state = state.copier(
      reservations: r.etat.active ? [...autres, r] : autres.toList(),
      receptions: r.etat == EtatReservation.demandee && !state.receptions.containsKey(r.id)
          ? {...state.receptions, r.id: maintenant()}
          : null,
    );
    if (!r.etat.active) _minuteries.remove(r.id)?.cancel();
  }

  void _surAccuse() {
    final a = _emetteur?.dernierAccuse.value;
    if (a?.abscisseM != null && ref.mounted) {
      state = state.copier(abscisseM: a!.abscisseM, enDeviation: a.enDeviation);
    }
  }

  /// RM-16 : événement du serveur à l'entrée en déviation et au retour sur la ligne.
  void _surDeviation(Json json) {
    if (json['serviceId'] != state.service?.id) return;
    final en = json['enDeviation'];
    if (en is bool) state = state.copier(enDeviation: en);
  }

  void _surFix() {
    final f = _emetteur?.dernierFix.value;
    if (f != null && ref.mounted) state = state.copier(fix: f);
  }

  /// Relit tout (démarrage, reconnexion). Hors réseau, garde l'état connu.
  Future<void> recharger() async {
    final generation = _generation;
    try {
      final parametres = await _depot.parametresPublics();
      final lignes = await ref.read(lignesProvider.future);
      final service = await _depot.serviceCourant();
      final reservations = service == null
          ? const <Reservation>[]
          : await _depot.reservationsActives();
      if (!ref.mounted) return;
      _emetteur?.parametres = parametres;
      final maintenant_ = maintenant();
      state = state.copier(charge: true, parametres: parametres, lignes: lignes);
      if (generation == _generation) {
        state = state.copier(
          service: service,
          sansService: service == null,
          reservations: reservations,
          receptions: {
            for (final r in reservations)
              if (r.etat == EtatReservation.demandee) r.id: state.receptions[r.id] ?? maintenant_,
          },
        );
      }
      _suivreService();
      final file = ref.read(fileActionsProvider);
      await file.rejouer();
      await _majDeposes();
    } catch (e) {
      debugPrint('[chauffeur] relecture impossible : $e');
      if (ref.mounted && !state.charge) state = state.copier(charge: true);
    }
  }

  /// Places et ligne, relues après chaque événement qui les change (dont une proposition, EF-88).
  Future<void> relireService() async {
    final generation = _generation;
    try {
      final s = await _depot.serviceCourant();
      if (!ref.mounted || generation != _generation) return;
      state = state.copier(service: s, sansService: s == null);
    } catch (e) {
      debugPrint('[chauffeur] service non relu : $e');
    }
  }

  Future<void> _majDeposes() async {
    final ids = await ref.read(fileActionsProvider).enAttente();
    if (ref.mounted) state = state.copier(deposesEnAttente: ids);
  }

  /// Démarre ou arrête l'émetteur et l'écran allumé selon le service.
  void _suivreService() {
    final enService = state.service != null;
    final e = _emetteur;
    if (e != null) {
      if (enService && !e.actif) {
        unawaited(ref.read(appareilProvider).demanderNotifications());
        e.demarrer();
      } else if (!enService && e.actif) {
        e.arreter();
      }
    }
    unawaited(ref.read(appareilProvider).ecranAllume(enService));
  }

  // --- Actions. Les erreurs (409, réseau) remontent à l'écran en ErreurApi. ---

  /// EF-15.
  Future<void> demarrer({
    required String vehiculeId,
    required String ligneId,
    required int placesLibres,
  }) async {
    final s = await _depot.demarrer(
      vehiculeId: vehiculeId,
      ligneId: ligneId,
      placesLibres: placesLibres,
    );
    _generation++;
    state = state.copier(service: s, reservations: const [], sansLigneInverse: true);
    _suivreService();
  }

  /// EF-17, EF-20, EF-22 et abandon : la réponse donne le nouvel état.
  Future<void> agir(String reservationId, ActionChauffeur action) async {
    final generation = _generation;
    final r = await _depot.action(reservationId, action);
    if (generation != _generation) return;
    _remplacer(r);
    await relireService();
  }

  /// EF-21 avec D5 a. Vrai si la dépose est partie, faux si elle attend le réseau ; dans les
  /// deux cas, l'écran la montre comme faite.
  Future<bool> deposer(String reservationId) async {
    final partie = await ref.read(fileActionsProvider).deposer(reservationId);
    final r = state.reservations.where((x) => x.id == reservationId).firstOrNull;
    if (r != null) {
      state = state.copier(
        reservations: state.reservations.where((x) => x.id != reservationId).toList(),
        // Les places se libèrent tout de suite à l'écran ; le serveur confirmera.
        service: state.service?.copierAvec(
          placesOccupees: (state.service!.placesOccupees - r.nbPlaces).clamp(0, 6),
        ),
      );
    }
    await _majDeposes();
    if (partie) await relireService();
    return partie;
  }

  /// EF-18 : MONTÉ (+1) et DESCENDU (−1).
  Future<void> corrigerPlaces(int delta) async {
    final generation = _generation;
    final s = await _depot.corrigerPlaces(delta);
    if (generation != _generation) return;
    state = state.copier(service: s);
  }

  /// D6 a, puis RM-13 : propose la ligne du sens inverse.
  Future<void> terminus() async {
    final generation = _generation;
    final r = await _depot.terminus();
    if (generation != _generation) return;
    final ligne = state.ligne;
    state = state.copier(
      service: r.service,
      reservations: state.reservations.where((x) => !r.terminees.contains(x.id)).toList(),
      ligneInverse: ligne == null ? null : ligneDuSensInverse(ligne, state.lignes),
    );
  }

  /// RM-13 / EF-23 : en un appui, sur la ligne proposée.
  Future<void> changerLigne(String ligneId) async {
    final generation = _generation;
    final s = await _depot.changerLigne(ligneId);
    if (generation != _generation) return;
    state = EtatChauffeur(
      charge: true,
      service: s,
      reservations: state.reservations,
      parametres: state.parametres,
      lignes: state.lignes,
      fix: state.fix,
      deposesEnAttente: state.deposesEnAttente,
    );
  }

  void ignorerLigneInverse() => state = state.copier(sansLigneInverse: true);

  /// EF-26.
  Future<void> terminer() async {
    await _depot.terminer();
    _generation++;
    state = EtatChauffeur(
      charge: true,
      parametres: state.parametres,
      lignes: state.lignes,
      deposesEnAttente: state.deposesEnAttente,
    );
    _suivreService();
  }
}

final serviceCourantProvider = NotifierProvider<ServiceCourantNotifier, EtatChauffeur>(
  ServiceCourantNotifier.new,
);

/// Le point de prise en charge du client suivi, pour la carte de l'écran 4.
LatLng? pointDuClient(EtatChauffeur e) => e.aPrendre.firstOrNull?.priseEnCharge;
