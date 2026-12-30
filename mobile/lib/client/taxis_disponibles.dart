import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../modeles/ligne.dart';
import '../modeles/reservation.dart';
import '../modeles/taxi_disponible.dart';
import 'client_depot.dart';
import 'geometrie.dart';

/// Taxis de la carte (EF-84), relus toutes les 5 s tant que l'écran de recherche est visible
/// (RepeterSiVisible). autoDispose : la liste est oubliée quand on quitte l'écran.
class TaxisDisponiblesNotifier extends Notifier<List<TaxiDisponible>> {
  /// Après trois échecs de suite (15 s), les positions affichées ne veulent plus rien dire : la
  /// carte est vidée. Un échec isolé ne fait pas clignoter les marqueurs.
  static const _echecsToleres = 3;
  int _echecs = 0;

  /// Vrai si la carte a été vidée faute de réseau, et non parce que les taxis sont partis.
  bool get coupure => _echecs >= _echecsToleres;

  @override
  List<TaxiDisponible> build() => const [];

  /// [ouvert] : taxi dont la fiche est ouverte ; il reste dans la liste même complet.
  Future<void> actualiser({String? ouvert}) async {
    try {
      final taxis = await ref.read(clientDepotProvider).taxisDisponibles(ouvert: ouvert);
      if (!ref.mounted) return;
      _echecs = 0;
      state = taxis;
    } catch (e) {
      debugPrint('[carte] taxis non relus : $e');
      if (ref.mounted && ++_echecs >= _echecsToleres && state.isNotEmpty) state = const [];
    }
  }
}

final taxisDisponiblesProvider =
    NotifierProvider.autoDispose<TaxisDisponiblesNotifier, List<TaxiDisponible>>(
      TaxisDisponiblesNotifier.new,
    );

/// Pourquoi un taxi de la carte ne peut pas être demandé.
enum Blocage {
  parti,
  sansReseau,
  complet,
  sansPosition,
  nonAJour,
  horsCorridor,
  taxiALaStation,
  dejaPasse,
  aucunArret,
  placesInsuffisantes,
}

/// Ce que le client peut demander à un taxi de la carte.
class PossibiliteDemande {
  const PossibiliteDemande({required this.arrets, required this.blocage, this.distanceTaxiM});

  /// Arrêts de la ligne situés après le client, dans l'ordre ; le dernier est le terminus.
  final List<Arret> arrets;

  /// Null : la demande peut partir. L'API revérifie tout sous verrou.
  final Blocage? blocage;

  /// Distance le long de la ligne entre le taxi et le client, null si elle n'a pas de sens.
  final int? distanceTaxiM;
}

/// Mêmes contrôles que POST /reservations, faits sur le téléphone pour expliquer le blocage avant
/// l'envoi : la position du client n'est donc envoyée qu'avec la demande (ENF-12).
PossibiliteDemande possibiliteDemande({
  required TaxiDisponible taxi,
  required LigneDetail ligne,
  required LatLng? depart,
  required ParametresPublics parametres,
  required int nbPlaces,
}) {
  if (depart == null) {
    return const PossibiliteDemande(arrets: [], blocage: Blocage.sansPosition);
  }
  final client = abscisseSurLigne(depart, ligne);
  final arrets = [
    for (final a in ligne.arrets)
      if ((a.abscisseM ?? 0) > client.abscisseM.round()) a,
  ];
  final horsCorridor = client.distanceM > parametres.corridorM;
  final clientALaStation = distanceM(depart, ligne.trace.first) <= parametres.stationRayonM;
  final distance = (client.abscisseM - taxi.abscisseM).round();

  Blocage? blocage;
  if (taxi.placesLibres < 1) {
    blocage = Blocage.complet;
  } else if (horsCorridor) {
    blocage = Blocage.horsCorridor;
  } else if (taxi.nonAJour) {
    blocage = Blocage.nonAJour;
  } else if (taxi.aLaStation && !clientALaStation) {
    blocage = Blocage.taxiALaStation; // RM-11
  } else if (!taxi.aLaStation && distance <= 0) {
    blocage = Blocage.dejaPasse; // EF-39
  } else if (arrets.isEmpty) {
    blocage = Blocage.aucunArret;
  } else if (nbPlaces > taxi.placesLibres) {
    blocage = Blocage.placesInsuffisantes; // RM-01, RM-05
  }
  return PossibiliteDemande(
    arrets: arrets,
    blocage: blocage,
    distanceTaxiM: horsCorridor || taxi.aLaStation || distance <= 0 ? null : distance,
  );
}
