import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../app/dependances.dart';
import '../config/saveur.dart';
import '../modeles/json.dart';
import '../modeles/proposition.dart';
import '../reseau/erreurs.dart';
import '../temps_reel/client_temps_reel.dart';
import '../temps_reel/temps_reel_providers.dart';
import 'alertes_sonores.dart';
import 'chauffeur_depot.dart';
import 'service_courant.dart';

/// EF-87 et EF-88 : clients en attente sur la ligne et proposition en cours.
@immutable
class EtatClientsAttente {
  const EtatClientsAttente({
    this.clients = const [],
    this.choisi,
    this.proposition,
    this.echeance,
    this.derniereFin,
  });

  /// Du plus proche au plus loin, dans l'ordre de l'API.
  final List<ClientEnAttente> clients;

  /// Attente choisie par le chauffeur ; null : le client le plus proche.
  final String? choisi;
  final PropositionChauffeur? proposition;

  /// Fin du délai de réponse, en heure locale du téléphone.
  final DateTime? echeance;

  /// Dernière proposition fermée : l'écran affiche son issue une fois.
  final PropositionChauffeur? derniereFin;

  /// Client montré dans la fiche. Un client choisi qui n'est plus là laisse la place au plus
  /// proche.
  ClientEnAttente? get affiche =>
      clients.where((c) => c.attenteId == choisi).firstOrNull ?? clients.firstOrNull;

  EtatClientsAttente copier({
    List<ClientEnAttente>? clients,
    String? choisi,
    PropositionChauffeur? proposition,
    DateTime? echeance,
    bool sansProposition = false,
    PropositionChauffeur? derniereFin,
  }) => EtatClientsAttente(
    clients: clients ?? this.clients,
    choisi: choisi ?? this.choisi,
    proposition: sansProposition ? null : (proposition ?? this.proposition),
    echeance: sansProposition ? null : (echeance ?? this.echeance),
    derniereFin: derniereFin ?? this.derniereFin,
  );
}

/// Repart de zéro à chaque service et à chaque changement de ligne. La liste est relue toutes
/// les 5 s par l'écran « En route », quand il est visible ; la proposition arrive aussi par le
/// temps réel et se relit après une coupure ou un redémarrage de l'app.
class ClientsAttenteNotifier extends Notifier<EtatClientsAttente> {
  static const _echecsToleres = 3;

  ChauffeurDepot get _depot => ref.read(chauffeurDepotProvider);

  int _echecs = 0;

  /// Change avec le service ou la ligne : une réponse partie avant ne compte plus.
  int _generation = 0;

  /// Propositions déjà fermées : un événement en retard ne les rouvre pas.
  final _fermees = <String>{};

  @override
  EtatClientsAttente build() {
    _generation++;
    _echecs = 0;
    final chauffeur = ref.watch(saveurProvider) == Saveur.chauffeur;
    final service = ref.watch(
      serviceCourantProvider.select((e) => (e.service?.id, e.service?.ligneId)),
    );
    if (!chauffeur || service.$1 == null) return const EtatClientsAttente();
    final tempsReel = ref.watch(tempsReelProvider);
    if (tempsReel != null) _ecouter(tempsReel);
    Future.microtask(recharger);
    return const EtatClientsAttente();
  }

  void _ecouter(ClientTempsReel tempsReel) {
    final abonnement = tempsReel.evenement('proposition').listen((d) {
      if (!ref.mounted) return;
      try {
        _appliquer(PropositionChauffeur.fromJson(lireObjet(d, 'proposition')));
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

  void _appliquer(PropositionChauffeur p) {
    if (_fermees.contains(p.id)) return;
    if (p.etat == EtatProposition.enAttente) {
      state = state.copier(
        proposition: p,
        echeance: state.proposition?.id == p.id
            ? state.echeance
            : ServiceCourantNotifier.maintenant().add(Duration(seconds: p.expireDansS)),
      );
    } else {
      _fermees.add(p.id);
      if (state.proposition?.id != p.id) return;
      state = state.copier(sansProposition: true, derniereFin: p);
      final oui = p.etat == EtatProposition.acceptee;
      unawaited(
        ref.read(alertesSonoresProvider).jouer(oui ? Alerte.propositionAcceptee : Alerte.annulee),
      );
    }
    // Les places bloquées, puis rendues ou réservées, changent le grand nombre de l'écran.
    unawaited(ref.read(serviceCourantProvider.notifier).relireService());
  }

  /// Relit la proposition en attente (démarrage, reconnexion, notification touchée).
  Future<void> recharger() async {
    final generation = _generation;
    final avant = state.proposition;
    try {
      final p = await _depot.propositionCourante();
      if (!ref.mounted || generation != _generation) return;
      if (p != null) {
        _appliquer(p);
      } else if (avant != null && state.proposition?.id == avant.id) {
        // Fermée pendant une coupure : l'état du service et les réservations font foi.
        _fermees.add(avant.id);
        state = state.copier(sansProposition: true);
        unawaited(ref.read(serviceCourantProvider.notifier).recharger());
        unawaited(actualiser());
      }
    } catch (e) {
      debugPrint('[proposition] relecture impossible : $e');
    }
  }

  /// Liste relue par l'écran « En route ». Après trois échecs (15 s), elle est vidée : une
  /// distance ancienne tromperait le chauffeur.
  Future<void> actualiser() async {
    final generation = _generation;
    if (ref.read(serviceCourantProvider).service == null) return;
    try {
      final clients = await _depot.clientsEnAttente();
      if (!ref.mounted || generation != _generation) return;
      _echecs = 0;
      state = state.copier(clients: clients);
      // Rattrape un événement perdu, seulement une fois le délai passé.
      final fin = state.echeance;
      if (fin != null && ServiceCourantNotifier.maintenant().isAfter(fin)) await recharger();
    } catch (e) {
      debugPrint('[clients] liste non relue : $e');
      if (!ref.mounted || generation != _generation) return;
      if (++_echecs >= _echecsToleres && state.clients.isNotEmpty) {
        state = state.copier(clients: const []);
      }
    }
  }

  void choisir(String attenteId) => state = state.copier(choisi: attenteId);

  /// Client d'après, du plus proche au plus loin, puis retour au premier.
  void suivant() {
    final a = state.affiche;
    if (a == null) return;
    final i = state.clients.indexOf(a);
    choisir(state.clients[(i + 1) % state.clients.length].attenteId);
  }

  /// EF-88. Un refus (409) remonte à l'écran, et la liste est relue : elle n'était plus à jour.
  Future<void> proposer(String attenteId) async {
    final generation = _generation;
    try {
      final p = await _depot.proposer(attenteId);
      if (!ref.mounted || generation != _generation) return;
      // L'API ne le liste plus : son marqueur devient celui de la proposition, sans attendre la
      // prochaine lecture.
      state = state.copier(
        clients: [
          for (final c in state.clients)
            if (c.attenteId != attenteId) c,
        ],
      );
      _appliquer(p);
    } catch (e) {
      if (!ErreurApi.depuis(e).reseau) unawaited(actualiser());
      rethrow;
    }
  }

  /// Le chauffeur retire sa proposition : pas de son ni de message, c'est son geste.
  Future<void> retirer() async {
    final p = state.proposition;
    if (p == null) return;
    final generation = _generation;
    // Un 409 (« le client vient d'accepter ») remonte ; la réservation arrive de son côté.
    await _depot.retirerProposition(p.id);
    if (!ref.mounted || generation != _generation) return;
    _fermees.add(p.id);
    if (state.proposition?.id == p.id) state = state.copier(sansProposition: true);
    await ref.read(serviceCourantProvider.notifier).relireService();
  }
}

final clientsAttenteProvider = NotifierProvider<ClientsAttenteNotifier, EtatClientsAttente>(
  ClientsAttenteNotifier.new,
);
