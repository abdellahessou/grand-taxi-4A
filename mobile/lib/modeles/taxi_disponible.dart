import 'package:latlong2/latlong.dart';

import 'json.dart';

/// GET /taxis/disponibles (EF-84) : un taxi de la carte du client. L'API n'envoie ni le nom du
/// chauffeur ni l'immatriculation.
class TaxiDisponible {
  const TaxiDisponible({
    required this.serviceId,
    required this.numeroTaxi,
    required this.ligneId,
    required this.ligneNom,
    required this.placesLibres,
    required this.note,
    required this.position,
    required this.abscisseM,
    required this.aLaStation,
    required this.nonAJour,
  });

  factory TaxiDisponible.fromJson(Json json) {
    final ligne = lireObjet(json['ligne'], 'ligne du taxi');
    final p = lireObjet(json['position'], 'position du taxi');
    return TaxiDisponible(
      serviceId: lireChamp<String>(json, 'serviceId'),
      numeroTaxi: lireChamp<String>(json, 'numeroTaxi'),
      ligneId: lireChamp<String>(ligne, 'id'),
      ligneNom: lireChamp<String>(ligne, 'nom'),
      placesLibres: lireChamp<num>(json, 'placesLibres').toInt(),
      note: lireDoubleOuNul(json, 'note'),
      position: LatLng(lireDouble(p, 'lat'), lireDouble(p, 'lon')),
      abscisseM: lireDouble(json, 'abscisseM'),
      aLaStation: lireChamp<bool>(json, 'aLaStation'),
      nonAJour: lireChamp<bool>(json, 'nonAJour'),
    );
  }

  final String serviceId;
  final String numeroTaxi;
  final String ligneId;
  final String ligneNom;
  final int placesLibres;
  final double? note;
  final LatLng position;

  /// Abscisse du taxi sur le tracé, calculée par l'API.
  final double abscisseM;

  /// RM-11 : réservable seulement par un client qui est à la station.
  final bool aLaStation;

  /// ENF-05 : position de plus de 20 s, taxi grisé.
  final bool nonAJour;
}
