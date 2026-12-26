import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../app/dependances.dart';
import '../auth/session.dart';
import '../config/saveur.dart';
import '../modeles/candidat.dart';
import '../modeles/json.dart';
import '../modeles/reservation.dart';
import '../temps_reel/client_temps_reel.dart';
import '../temps_reel/temps_reel_providers.dart';
import 'client_depot.dart';

/// État de la réservation du client, source de vérité de tous les écrans après la recherche.
@immutable
class EtatReservationCourante {
  const EtatReservationCourante({
    this.reservation,
    this.echeance,
    this.taxi,
    this.taxiAuPoint = false,
    this.positionTaxiIndisponible = false,
    this.taxiSansNouvelles = false,
    this.taxiEnDeviation = false,
    this.finale,
    this.chargee = false,
  });

  /// Réservation active (DEMANDEE à A_BORD), ou TERMINEE tant que l'écran de fin est ouvert.
  final Reservation? reservation;

  /// D2 : fin du compte à rebours d'une demande, en heure locale du téléphone.
  final DateTime? echeance;
  final PositionTaxi? taxi;

  /// « taxi:au-point » reçu : le taxi est à moins de 100 m du point (séquence 08).
  final bool taxiAuPoint;

  /// ENF-05 : « taxi:non-a-jour » (20 s) reçu depuis la dernière position.
  final bool positionTaxiIndisponible;

  /// RM-18 : « taxi:position-indisponible » (60 s) reçu depuis la dernière position. Sans
  /// nouvelle position, le système annule la réservation à 3 min.
  final bool taxiSansNouvelles;

  /// RM-16 (6-C) : « taxi:deviation » reçu, jusqu'à « taxi:retour-ligne ». Le bandeau du suivi
  /// rappelle que l'annulation ne compte pas contre le client.
  final bool taxiEnDeviation;

  /// Dernière réservation sortie par Refusée, Annulée, Expirée ou client absent : l'app
  /// affiche son message une fois (EF-06) et choisit l'écran de retour.
  final Reservation? finale;

  /// Vrai après la première lecture de GET /reservations/courante.
  final bool chargee;
}

/// Ce que l'app sait du taxi suivi : dernière position et avertissement en cours.
/// Une position n'efface l'avertissement que si elle est vraiment récente : jugée à jour par
/// le serveur, et reçue par lui après celle dont l'avertissement parle (défaut n° 12). Toutes
/// les heures comparées viennent du serveur.
@immutable
class _SuiviTaxi {
  const _SuiviTaxi(this.serviceId, {this.position, this.averti, this.sansNouvelles = false});

  final String serviceId;
  final PositionTaxi? position;

  /// Heure de la position dont parle l'avertissement affiché, null sans avertissement.
  final DateTime? averti;

  /// RM-18 : l'avertissement est celui de 60 s.
  final bool sansNouvelles;

  _SuiviTaxi avecPosition(PositionTaxi p) {
    final connue = position;
    if (connue != null && p.recuLe.isBefore(connue.recuLe)) return this; // arrivée en retard
    final recente = p.aJour && (averti == null || p.recuLe.isAfter(averti!));
    return _SuiviTaxi(
      serviceId,
      position: p,
      averti: recente ? null : averti,
      sansNouvelles: !recente && sansNouvelles,
    );
  }

  _SuiviTaxi avecAvertissement(Json json, {required bool sansNouvelles}) {
    final recuLe = switch (json['recuLe']) {
      final num ms => DateTime.fromMillisecondsSinceEpoch(ms.toInt()),
      _ => position?.recuLe ?? DateTime.fromMillisecondsSinceEpoch(0),
    };
    // Une position plus récente est déjà là : l'avertissement est périmé.
    if (position?.recuLe.isAfter(recuLe) ?? false) return this;
    final memePerte = averti != null && !recuLe.isAfter(averti!);
    return _SuiviTaxi(
      serviceId,
      position: position,
      averti: recuLe,
      sansNouvelles: sansNouvelles || (memePerte && this.sansNouvelles),
    );
  }
}

/// Une réservation à la fois (index reservation_une_active_par_client côté API).
/// Alimentée par les réponses REST et par les événements socket ; relit
/// GET /reservations/courante au démarrage et après chaque reconnexion du temps réel, pour
/// rattraper les événements perdus pendant une coupure (perte de réseau, app en veille).
class ReservationCouranteNotifier extends Notifier<EtatReservationCourante> {
  ClientDepot get _depot => ref.read(clientDepotProvider);

  /// Horloge du compte à rebours, remplacée dans les tests.
  static DateTime Function() maintenant = DateTime.now;

  /// 6-D : dernière réservation annoncée « au point ». À la connexion, le serveur renvoie
  /// l'événement avant que GET /reservations/courante ait répondu : on le garde pour elle.
  String? _auPoint;

  /// Taxi suivi. Même cas que [_auPoint] : quand l'app se rouvre, la position et
  /// l'avertissement arrivent avant la réservation ; ils sont gardés pour elle.
  _SuiviTaxi? _suivi;

  /// 6-E : déviations annoncées (RM-16), réservation → taxi (serviceId). Même cas que
  /// [_auPoint] : une déviation reçue avant la réservation est gardée ici, puis appliquée
  /// seulement si la réservation lue est celle-ci, dans ce taxi.
  final Map<String, String> _deviations = {};

  @override
  EtatReservationCourante build() {
    final client = ref.watch(saveurProvider) == Saveur.client;
    final connecte = ref.watch(sessionProvider.select((s) => s.active));
    _suivi = null;
    if (!client || !connecte) return const EtatReservationCourante(chargee: true);

    final tempsReel = ref.watch(tempsReelProvider);
    if (tempsReel != null) _ecouter(tempsReel);
    Future.microtask(recharger);
    return const EtatReservationCourante();
  }

  void _ecouter(ClientTempsReel tempsReel) {
    final abonnements = <StreamSubscription<Object?>>[
      tempsReel.evenement('reservation').listen((d) => _surEvenement(d, _surReservation)),
      tempsReel.evenement('taxi:position').listen((d) => _surEvenement(d, _surPosition)),
      tempsReel.evenement('taxi:au-point').listen((d) => _surEvenement(d, _surAuPoint)),
      tempsReel.evenement('taxi:non-a-jour').listen((d) => _surEvenement(d, _surIndisponible)),
      tempsReel
          .evenement('taxi:position-indisponible')
          .listen((d) => _surEvenement(d, _surSansNouvelles)),
      tempsReel.evenement('taxi:deviation').listen((d) => _surEvenement(d, _surDeviation)),
      tempsReel.evenement('taxi:retour-ligne').listen((d) => _surEvenement(d, _surRetourLigne)),
    ];
    var etatPrecedent = tempsReel.etat.value;
    void surEtat() {
      final e = tempsReel.etat.value;
      // Reconnexion : des transitions ont pu être émises pendant la coupure.
      if (e == EtatTempsReel.connecte && etatPrecedent != EtatTempsReel.connecte) {
        unawaited(recharger());
      }
      etatPrecedent = e;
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
      debugPrint('[réservation] événement ignoré : $e');
    }
  }

  void _surReservation(Json json) {
    final r = Reservation.fromJson(json);
    final actuelle = state.reservation;
    // Une réservation d'un autre écran (autre appareil) n'écrase pas celle affichée.
    if (actuelle != null && actuelle.id != r.id) return;
    appliquer(r);
  }

  void _surPosition(Json json) {
    final p = PositionTaxi.fromJson(json);
    _suivre(p.serviceId, (s) => s.avecPosition(p));
  }

  /// Applique [changer] au suivi du taxi [serviceId], sauf s'il n'est pas celui de la réservation.
  void _suivre(Object? serviceId, _SuiviTaxi Function(_SuiviTaxi) changer) {
    if (serviceId is! String) return;
    final r = state.reservation;
    if (r != null && r.serviceId != serviceId) return;
    final avant = _suivi;
    _suivi = changer(avant?.serviceId == serviceId ? avant! : _SuiviTaxi(serviceId));
    if (r != null) state = _copie();
  }

  void _surAuPoint(Json json) {
    _auPoint = json['reservationId'] as String?;
    if (json['reservationId'] != state.reservation?.id) return;
    state = _copie(taxiAuPoint: true);
  }

  void _surIndisponible(Json json) =>
      _suivre(json['serviceId'], (s) => s.avecAvertissement(json, sansNouvelles: false));

  /// Le premier message reste affiché, même si son événement s'est perdu.
  void _surSansNouvelles(Json json) =>
      _suivre(json['serviceId'], (s) => s.avecAvertissement(json, sansNouvelles: true));

  void _surDeviation(Json json) => _noterDeviation(json, true);

  /// Renvoyé à chaque connexion quand le taxi est sur sa ligne, même si le client n'a jamais
  /// vu de déviation : il enlève le bandeau, sans message.
  void _surRetourLigne(Json json) => _noterDeviation(json, false);

  void _noterDeviation(Json json, bool enDeviation) {
    final reservationId = json['reservationId'];
    final serviceId = json['serviceId'];
    if (reservationId is! String || serviceId is! String) return;
    final actuelle = state.reservation;
    // Réservation déjà connue : un événement d'une autre réservation ou d'un autre taxi est
    // ignoré.
    if (actuelle != null && (actuelle.id != reservationId || actuelle.serviceId != serviceId)) {
      return;
    }
    if (enDeviation) {
      _deviations[reservationId] = serviceId;
    } else if (_deviations[reservationId] == serviceId) {
      _deviations.remove(reservationId);
    }
    if (actuelle != null) state = _copie(taxiEnDeviation: enDeviation);
  }

  /// Relit la réservation active. Si celle qu'on suivait a disparu (terminée pendant une
  /// coupure), son détail donne l'état final.
  Future<void> recharger() async {
    final avant = state.reservation;
    try {
      final r = await _depot.courante();
      if (!ref.mounted) return;
      if (r.valeur != null) {
        appliquer(r.valeur!, heureServeur: r.heureServeur);
      } else if (avant != null && avant.etat.active) {
        appliquer(await _depot.detail(avant.id));
      }
    } catch (e) {
      // Hors réseau : on garde l'état connu ; la prochaine reconnexion relira.
      debugPrint('[réservation] relecture impossible : $e');
    }
    if (ref.mounted && !state.chargee) state = _copie(chargee: true);
  }

  /// Nouvelle version de la réservation (réponse REST ou événement). Une réponse peut arriver
  /// après un événement plus récent (défaut n° 17) : une version en retard sur l'état connu est
  /// ignorée, sinon l'écran reviendrait à « À bord » alors que la course est terminée.
  void appliquer(Reservation r, {DateTime? heureServeur}) {
    if (!ref.mounted) return;
    final connue = state.reservation ?? state.finale;
    if (connue?.id == r.id && r.etat.avancement < connue!.etat.avancement) return;
    if (r.etat.active || r.etat == EtatReservation.terminee) {
      final memeResa = state.reservation?.id == r.id;
      // Suivi d'une autre réservation ou d'un autre taxi : oublié.
      if ((state.reservation != null && !memeResa) || _suivi?.serviceId != r.serviceId) {
        _suivi = null;
      }
      state = EtatReservationCourante(
        reservation: r,
        echeance: r.etat == EtatReservation.demandee
            ? (memeResa && state.echeance != null ? state.echeance : _echeance(r, heureServeur))
            : null,
        taxi: _suivi?.position,
        taxiAuPoint: r.id == _auPoint,
        positionTaxiIndisponible: _suivi?.averti != null,
        taxiSansNouvelles: _suivi?.sansNouvelles ?? false,
        taxiEnDeviation: _deviations[r.id] == r.serviceId,
        chargee: true,
      );
    } else {
      _suivi = null;
      state = EtatReservationCourante(finale: r, chargee: true);
    }
  }

  /// D2 (a). Avec l'heure du serveur (en-tête Date) : reste = expireLe − heure du serveur,
  /// insensible au décalage de l'horloge du téléphone. Sans elle (navigateur, où l'en-tête
  /// n'est pas lisible) : la durée de la demande, lancée à la réception.
  DateTime _echeance(Reservation r, DateTime? heureServeur) {
    final reste = heureServeur != null ? r.expireLe.difference(heureServeur) : r.dureeDemande;
    final borne = reste.isNegative
        ? Duration.zero
        : (reste > r.dureeDemande ? r.dureeDemande : reste);
    return maintenant().add(borne);
  }

  EtatReservationCourante _copie({bool? taxiAuPoint, bool? taxiEnDeviation, bool? chargee}) =>
      EtatReservationCourante(
        reservation: state.reservation,
        echeance: state.echeance,
        taxi: _suivi?.position,
        taxiAuPoint: taxiAuPoint ?? state.taxiAuPoint,
        positionTaxiIndisponible: _suivi?.averti != null,
        taxiSansNouvelles: _suivi?.sansNouvelles ?? false,
        taxiEnDeviation: taxiEnDeviation ?? state.taxiEnDeviation,
        finale: state.finale,
        chargee: chargee ?? state.chargee,
      );

  /// EF-05. Erreurs (409 places prises, réseau…) remontées à l'écran en ErreurApi.
  Future<void> reserver({
    required Candidat candidat,
    required int nbPlaces,
    required LatLng priseEnCharge,
    required LatLng depose,
    required String cle,
  }) async {
    final r = await _depot.reserver(
      serviceId: candidat.serviceId,
      nbPlaces: nbPlaces,
      priseEnCharge: priseEnCharge,
      depose: depose,
      cle: cle,
    );
    appliquer(r.valeur, heureServeur: r.heureServeur);
  }

  /// EF-08 / RM-08.
  Future<void> annuler() async {
    final r = state.reservation;
    if (r == null) return;
    appliquer(await _depot.annuler(r.id));
  }

  /// A5 / RM-17. L'état reste À bord : la détection termine la course.
  Future<void> descendreIci() async {
    final r = state.reservation;
    if (r == null) return;
    appliquer(await _depot.descendreIci(r.id));
  }

  /// Écran de fin quitté : la réservation TERMINEE n'est plus « courante ».
  void terminer() {
    if (state.reservation?.etat == EtatReservation.terminee) {
      _suivi = null;
      state = const EtatReservationCourante(chargee: true);
    }
  }
}

final reservationCouranteProvider =
    NotifierProvider<ReservationCouranteNotifier, EtatReservationCourante>(
      ReservationCouranteNotifier.new,
    );
