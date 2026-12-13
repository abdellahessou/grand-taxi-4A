import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../carte/lignes_depot.dart';
import '../modeles/candidat.dart';
import '../modeles/ligne.dart';
import '../position/service_position.dart';
import 'client_depot.dart';
import 'geometrie.dart';

/// Un lieu affiché : un point et son nom (« Près de Rond-point Souissi », « Hay Riad »…).
@immutable
class Lieu {
  const Lieu(this.point, this.nom);

  final LatLng point;
  final String nom;
}

@immutable
class EtatParcours {
  const EtatParcours({
    this.depart,
    this.departArret,
    this.erreurPosition,
    this.localisation = false,
    this.destination,
    this.resultat,
    this.recherche = false,
    this.erreurRecherche,
    this.candidat,
  });

  /// Position GPS du client (lue une fois, ENF-12).
  final LatLng? depart;

  /// Arrêt à moins de 300 m du départ, pour l'afficher (null : « Position GPS »).
  final Arret? departArret;
  final PositionIndisponible? erreurPosition;
  final bool localisation;
  final Lieu? destination;
  final ResultatRecherche? resultat;
  final bool recherche;
  final Object? erreurRecherche;
  final Candidat? candidat;

  bool get pretARechercher => depart != null && destination != null;

  EtatParcours copier({
    LatLng? depart,
    Arret? departArret,
    PositionIndisponible? erreurPosition,
    bool effacerErreurPosition = false,
    bool? localisation,
    Lieu? destination,
    ResultatRecherche? resultat,
    bool effacerResultat = false,
    bool? recherche,
    Object? erreurRecherche,
    bool effacerErreurRecherche = false,
    Candidat? candidat,
    bool effacerCandidat = false,
  }) => EtatParcours(
    depart: depart ?? this.depart,
    departArret: departArret ?? this.departArret,
    erreurPosition: effacerErreurPosition ? null : (erreurPosition ?? this.erreurPosition),
    localisation: localisation ?? this.localisation,
    destination: destination ?? this.destination,
    resultat: effacerResultat ? null : (resultat ?? this.resultat),
    recherche: recherche ?? this.recherche,
    erreurRecherche: effacerErreurRecherche ? null : (erreurRecherche ?? this.erreurRecherche),
    candidat: effacerCandidat ? null : (candidat ?? this.candidat),
  );
}

/// Écrans 1 à 3 : départ, destination, résultats de la recherche et taxi choisi.
class ParcoursRechercheNotifier extends Notifier<EtatParcours> {
  @override
  EtatParcours build() => const EtatParcours();

  Future<List<LigneDetail>> _lignes() => ref.read(lignesProvider.future);

  /// EF-02 : lecture unique de la position, au moment de la recherche (ENF-12).
  Future<void> localiser() async {
    state = state.copier(localisation: true, effacerErreurPosition: true);
    try {
      final p = await ref.read(servicePositionProvider).positionActuelle();
      final lignes = await _lignes();
      if (!ref.mounted) return;
      state = EtatParcours(
        depart: p,
        departArret: arretLePlusProche(p, lignes),
        destination: state.destination,
      );
    } on PositionIndisponible catch (e) {
      if (ref.mounted) state = state.copier(localisation: false, erreurPosition: e);
    } catch (_) {
      // Lignes non chargées : le départ reste sans nom.
      if (ref.mounted) state = state.copier(localisation: false);
    }
  }

  void choisirDestination(Lieu lieu) =>
      state = state.copier(destination: lieu, effacerResultat: true, effacerCandidat: true);

  /// EF-03 / EF-04.
  Future<void> rechercher() async {
    final depart = state.depart, destination = state.destination;
    if (depart == null || destination == null) return;
    state = state.copier(recherche: true, effacerErreurRecherche: true);
    try {
      final r = await ref
          .read(clientDepotProvider)
          .rechercher(position: depart, destination: destination.point);
      if (ref.mounted) state = state.copier(recherche: false, resultat: r);
    } catch (e) {
      if (ref.mounted) state = state.copier(recherche: false, erreurRecherche: e);
    }
  }

  void choisir(Candidat c) => state = state.copier(candidat: c);
}

final parcoursRechercheProvider = NotifierProvider<ParcoursRechercheNotifier, EtatParcours>(
  ParcoursRechercheNotifier.new,
);
