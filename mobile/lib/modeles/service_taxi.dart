import 'json.dart';

/// Service ouvert du chauffeur (ServiceTaxi côté API, partie 4A).
class ServiceTaxi {
  const ServiceTaxi({
    required this.id,
    required this.vehiculeId,
    required this.ligneId,
    required this.capacite,
    required this.placesOccupees,
    required this.placesReservees,
    required this.aLaStation,
  });

  factory ServiceTaxi.fromJson(Json json) => ServiceTaxi(
    id: lireChamp<String>(json, 'id'),
    vehiculeId: lireChamp<String>(json, 'vehiculeId'),
    ligneId: lireChamp<String>(json, 'ligneId'),
    capacite: lireChamp<num>(json, 'capacite').toInt(),
    placesOccupees: lireChamp<num>(json, 'placesOccupees').toInt(),
    placesReservees: lireChamp<num>(json, 'placesReservees').toInt(),
    aLaStation: json['aLaStation'] == true,
  );

  final String id;
  final String vehiculeId;
  final String ligneId;
  final int capacite;

  /// Passagers à bord, réservations prises en charge comprises.
  final int placesOccupees;

  /// Places promises à des clients pas encore montés (ACCEPTEE, EN_APPROCHE, DEMANDEE).
  final int placesReservees;
  final bool aLaStation;

  int get placesLibres => capacite - placesOccupees - placesReservees;

  ServiceTaxi copierAvec({int? placesOccupees, int? placesReservees}) => ServiceTaxi(
    id: id,
    vehiculeId: vehiculeId,
    ligneId: ligneId,
    capacite: capacite,
    placesOccupees: placesOccupees ?? this.placesOccupees,
    placesReservees: placesReservees ?? this.placesReservees,
    aLaStation: aLaStation,
  );
}

/// D1 a (5C) : véhicule validé du chauffeur (GET /services/vehicules).
class Vehicule {
  const Vehicule({
    required this.id,
    required this.immatriculation,
    required this.numeroTaxi,
    required this.capacite,
  });

  factory Vehicule.fromJson(Json json) => Vehicule(
    id: lireChamp<String>(json, 'id'),
    immatriculation: lireChamp<String>(json, 'immatriculation'),
    numeroTaxi: lireChamp<String>(json, 'numeroTaxi'),
    capacite: lireChamp<num>(json, 'capacite').toInt(),
  );

  final String id;
  final String immatriculation;
  final String numeroTaxi;
  final int capacite;
}

/// Accusé de l'API pour une position (AccusePosition, temps-reel.gateway.ts).
class AccusePosition {
  const AccusePosition({
    required this.ok,
    this.abscisseM,
    this.aLaStation,
    this.raison,
    this.enDeviation,
  });

  factory AccusePosition.depuis(Object? brut) {
    if (brut is! Map) return const AccusePosition(ok: false, raison: 'accusé illisible');
    return AccusePosition(
      ok: brut['ok'] == true,
      abscisseM: (brut['abscisse'] as num?)?.round(),
      aLaStation: brut['aLaStation'] as bool?,
      raison: brut['raison'] as String?,
      enDeviation: brut['enDeviation'] as bool?,
    );
  }

  final bool ok;

  /// Null quand la position est ignorée (trop rapprochée ou plus ancienne que la dernière).
  final int? abscisseM;
  final bool? aLaStation;
  final String? raison;

  /// RM-16 (6-C) : le taxi est en déviation imposée (null avec une API antérieure à 6-C).
  final bool? enDeviation;
}
