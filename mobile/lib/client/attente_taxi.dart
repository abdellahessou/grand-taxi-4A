import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../app/dependances.dart';
import '../auth/session.dart';
import '../config/saveur.dart';
import '../modeles/json.dart';
import '../modeles/proposition.dart';
import '../reseau/erreurs.dart';
import '../temps_reel/client_temps_reel.dart';
import '../temps_reel/temps_reel_providers.dart';
import 'client_depot.dart';
import 'parcours_recherche.dart';
import 'reservation_courante.dart';

/// Ce que le client cherche : gardé sur le téléphone pour renouveler l'attente.
@immutable
class Recherche {
  const Recherche({required this.depart, required this.destination, required this.nbPlaces});

  final LatLng depart;
  final Lieu destination;
  final int nbPlaces;
}

/// Message à montrer une fois au client. L'écran choisit le texte (fichier de langue), sauf pour
/// un refus de l'API, déjà écrit en français.
@immutable
class MessageAttente {
  const MessageAttente(this.fin, {this.numeroTaxi, this.texteApi});

  final EtatProposition? fin;
  final String? numeroTaxi;
  final String? texteApi;
}

/// EF-86 et EF-89 : le client est visible des chauffeurs, puis répond à leurs propositions.
@immutable
class EtatAttenteTaxi {
  const EtatAttenteTaxi({
    this.recherche,
    this.proposition,
    this.echeance,
    this.message,
    this.sansReseau = false,
  });

  /// Non null : le client est visible, tant que l'app renouvelle l'attente.
  final Recherche? recherche;
  final PropositionClient? proposition;

  /// Fin du compte à rebours, en heure locale du téléphone.
  final DateTime? echeance;
  final MessageAttente? message;

  /// Le dernier renouvellement n'est pas parti : l'attente s'éteint seule sur le serveur.
  final bool sansReseau;

  /// L'écran d'attente est imposé (app.dart). Une proposition s'affiche même sans attente
  /// connue du téléphone : c'est le cas après un redémarrage de l'app.
  bool get ouverte => recherche != null || proposition != null;
}

/// Attente du client et proposition reçue.
///
/// - L'attente vit 60 s dans Redis ; l'écran la renouvelle toutes les
///   20 s, seulement quand il est visible. App fermée ou en arrière-plan : elle disparaît seule.
/// - Une proposition arrive par le temps réel, ou par relecture au démarrage, à la reconnexion et
///   à chaque renouvellement : un événement perdu est rattrapé.
class AttenteTaxiNotifier extends Notifier<EtatAttenteTaxi> {
  static const periode = Duration(seconds: 20);

  /// Horloge du compte à rebours, remplacée dans les tests.
  static DateTime Function() maintenant = DateTime.now;

  ClientDepot get _depot => ref.read(clientDepotProvider);

  /// Propositions déjà fermées : un événement en retard ne les rouvre pas.
  final _fermees = <String>{};

  /// Réponse en cours d'envoi : c'est elle qui donne le message, pas l'événement du serveur.
  String? _reponseEnCours;

  @override
  EtatAttenteTaxi build() {
    final client = ref.watch(saveurProvider) == Saveur.client;
    final connecte = ref.watch(sessionProvider.select((s) => s.active));
    if (!client || !connecte) return const EtatAttenteTaxi();

    // Une réservation, d'où qu'elle vienne, met fin à l'attente.
    ref.listen(reservationCouranteProvider, (_, e) {
      if ((e.reservation?.etat.active ?? false) && state.ouverte) _finir();
    });
    final tempsReel = ref.watch(tempsReelProvider);
    if (tempsReel != null) _ecouter(tempsReel);
    Future.microtask(recharger);
    return const EtatAttenteTaxi();
  }

  void _ecouter(ClientTempsReel tempsReel) {
    final abonnement = tempsReel.evenement('proposition').listen((d) {
      if (!ref.mounted) return;
      try {
        _appliquer(PropositionClient.fromJson(lireObjet(d, 'proposition')));
      } on FormatException catch (e) {
        debugPrint('[proposition] événement ignoré : $e');
      }
    });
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
      abonnement.cancel();
      tempsReel.etat.removeListener(surEtat);
    });
  }

  void _appliquer(PropositionClient p) {
    if (_fermees.contains(p.id)) return;
    if (p.etat == EtatProposition.enAttente) {
      final connue = state.proposition;
      state = EtatAttenteTaxi(
        recherche: state.recherche,
        proposition: p,
        // La première réception fixe la fin : une relecture ne rallonge pas le délai.
        echeance: connue?.id == p.id
            ? state.echeance
            : maintenant().add(Duration(seconds: p.expireDansS)),
        sansReseau: state.sansReseau,
      );
      return;
    }
    _fermees.add(p.id);
    if (_reponseEnCours == p.id || state.proposition?.id != p.id) return;
    if (p.etat == EtatProposition.acceptee) {
      // Le Oui est passé mais sa réponse s'est perdue : la réservation existe déjà.
      unawaited(ref.read(reservationCouranteProvider.notifier).recharger());
      return;
    }
    _sansProposition(MessageAttente(p.etat, numeroTaxi: p.numeroTaxi));
  }

  void _sansProposition(MessageAttente? message) => state = EtatAttenteTaxi(
    recherche: state.recherche,
    message: message,
    sansReseau: state.sansReseau,
  );

  void _finir([MessageAttente? message]) => state = EtatAttenteTaxi(message: message);

  /// Relit la proposition en attente. Si celle affichée n'y est plus, elle s'est fermée pendant
  /// une coupure.
  Future<void> recharger() async {
    final avant = state.proposition;
    try {
      final p = await _depot.propositionCourante();
      if (!ref.mounted) return;
      if (p != null) {
        _appliquer(p);
      } else if (avant != null &&
          state.proposition?.id == avant.id &&
          _reponseEnCours != avant.id) {
        _fermees.add(avant.id);
        final fin = maintenant().isBefore(state.echeance!)
            ? EtatProposition.annulee
            : EtatProposition.expiree;
        _sansProposition(MessageAttente(fin, numeroTaxi: avant.numeroTaxi));
        // Fermée par un Oui dont la réponse s'est perdue : la réservation ouvre le suivi.
        unawaited(ref.read(reservationCouranteProvider.notifier).recharger());
      }
    } catch (e) {
      debugPrint('[proposition] relecture impossible : $e');
    }
  }

  /// EF-86. Les refus de l'API (aucune ligne, réservation en cours) remontent à l'écran.
  Future<void> activer(Recherche r) async {
    await _envoyer(r);
    if (ref.mounted) state = EtatAttenteTaxi(recherche: r, proposition: state.proposition);
  }

  Future<void> _envoyer(Recherche r) =>
      _depot.attendre(position: r.depart, destination: r.destination.point, nbPlaces: r.nbPlaces);

  /// Appelé par l'écran toutes les [periode] tant qu'il est visible.
  Future<void> renouveler() async {
    final r = state.recherche;
    if (r != null) {
      try {
        await _envoyer(r);
        if (!ref.mounted) return;
        if (!identical(state.recherche, r)) {
          // Arrêt demandé pendant l'envoi : ce renouvellement a pu remettre l'attente.
          if (state.recherche == null) await _depot.arreterAttente();
          return;
        }
        if (state.sansReseau) _noterReseau(coupe: false);
      } catch (e) {
        if (!ref.mounted || !identical(state.recherche, r)) return;
        final err = ErreurApi.depuis(e);
        if (err.statut == 409 || err.statut == 403) {
          // Déjà une réservation (autre appareil, réponse perdue), ligne fermée, compte suspendu.
          _finir(MessageAttente(null, texteApi: err.message));
          unawaited(ref.read(reservationCouranteProvider.notifier).recharger());
          return;
        }
        _noterReseau(coupe: true);
      }
    }
    await recharger();
  }

  void _noterReseau({required bool coupe}) => state = EtatAttenteTaxi(
    recherche: state.recherche,
    proposition: state.proposition,
    echeance: state.echeance,
    message: state.message,
    sansReseau: coupe,
  );

  /// Le client arrête : il n'est plus visible, et une proposition qu'il n'a pas vue est annulée.
  Future<void> arreter() async {
    final p = state.proposition;
    if (p != null) _fermees.add(p.id);
    _finir();
    try {
      await _depot.arreterAttente();
    } catch (e) {
      // Hors réseau : sans renouvellement, l'attente disparaît seule en une minute.
      debugPrint('[attente] arrêt non envoyé : $e');
    }
  }

  /// EF-89, Oui : la réservation créée prend la suite (écran de suivi).
  Future<void> accepter() => _repondre((id) async {
    final r = await _depot.accepterProposition(id);
    if (!ref.mounted) return;
    _fermees.add(id);
    ref.read(reservationCouranteProvider.notifier).appliquer(r);
    if (state.ouverte) _finir();
  });

  /// EF-89, Non : le client reste visible des autres chauffeurs.
  Future<void> refuser() => _repondre((id) async {
    await _depot.refuserProposition(id);
    if (!ref.mounted) return;
    _fermees.add(id);
    if (state.proposition?.id == id) _sansProposition(null);
  });

  Future<void> _repondre(Future<void> Function(String id) envoyer) async {
    final p = state.proposition;
    if (p == null || _reponseEnCours != null) return;
    _reponseEnCours = p.id;
    try {
      await envoyer(p.id);
    } catch (e) {
      final err = ErreurApi.depuis(e);
      // Sans réseau, on ne sait pas si la réponse est passée : la proposition reste affichée et
      // la même réponse peut être renvoyée, l'API la rejoue sans rien compter deux fois.
      if (err.reseau || err.statut == null || err.statut! >= 500) rethrow;
      if (!ref.mounted) return;
      _fermees.add(p.id);
      if (state.proposition?.id == p.id) {
        _sansProposition(MessageAttente(null, texteApi: err.message));
      }
      // 409 « déjà acceptée » : la réservation existe, elle ouvre l'écran de suivi.
      unawaited(ref.read(reservationCouranteProvider.notifier).recharger());
    } finally {
      _reponseEnCours = null;
    }
  }
}

final attenteTaxiProvider = NotifierProvider<AttenteTaxiNotifier, EtatAttenteTaxi>(
  AttenteTaxiNotifier.new,
);
