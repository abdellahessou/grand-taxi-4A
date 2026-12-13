import 'package:latlong2/latlong.dart';

import 'json.dart';

/// POST /recherches : une ligne qui relie la position du client à sa destination.
class LigneTrouvee {
  const LigneTrouvee({
    required this.id,
    required this.nom,
    required this.abscisseClientM,
    required this.abscisseDestinationM,
  });

  factory LigneTrouvee.fromJson(Json json) => LigneTrouvee(
    id: lireChamp<String>(json, 'id'),
    nom: lireChamp<String>(json, 'nom'),
    abscisseClientM: lireChamp<num>(json, 'abscisseClientM').round(),
    abscisseDestinationM: lireChamp<num>(json, 'abscisseDestinationM').round(),
  );

  final String id;
  final String nom;
  final int abscisseClientM;
  final int abscisseDestinationM;
}

/// Un taxi candidat (classement.ts côté API), déjà classé par l'API.
class Candidat {
  const Candidat({
    required this.serviceId,
    required this.ligneId,
    required this.ligneNom,
    required this.numeroTaxi,
    required this.placesLibres,
    required this.noteChauffeur,
    required this.etaS,
    required this.nonAJour,
    required this.ageS,
    required this.position,
    this.ligneCroisee = false,
  });

  factory Candidat.fromJson(Json json) {
    final p = lireObjet(json['position'], 'position du taxi');
    return Candidat(
      serviceId: lireChamp<String>(json, 'serviceId'),
      ligneId: lireChamp<String>(json, 'ligneId'),
      ligneNom: lireChamp<String>(json, 'ligneNom'),
      numeroTaxi: lireChamp<String>(json, 'numeroTaxi'),
      placesLibres: lireChamp<num>(json, 'placesLibres').toInt(),
      noteChauffeur: lireDoubleOuNul(json, 'noteChauffeur'),
      etaS: lireChamp<num>(json, 'etaS').round(),
      nonAJour: lireChamp<bool>(json, 'nonAJour'),
      ageS: lireChamp<num>(json, 'ageS').round(),
      position: LatLng(lireDouble(p, 'lat'), lireDouble(p, 'lon')),
      // Trajets croisés en S11–S12 : l'API ne l'envoie pas encore, faux par défaut.
      ligneCroisee: json['ligneCroisee'] == true,
    );
  }

  final String serviceId;
  final String ligneId;
  final String ligneNom;
  final String numeroTaxi;
  final int placesLibres;
  final double? noteChauffeur;
  final int etaS;

  /// Position reçue il y a plus de position_non_a_jour_s : taxi grisé, pas réservable.
  final bool nonAJour;
  final int ageS;
  final LatLng position;
  final bool ligneCroisee;

  /// ETA arrondie à la minute supérieure, au moins 1 (« 0 min » ne veut rien dire).
  int get etaMin => (etaS / 60).ceil().clamp(1, 999);
}

class ResultatRecherche {
  const ResultatRecherche({required this.lignes, required this.candidats});

  factory ResultatRecherche.fromJson(Json json) => ResultatRecherche(
    lignes: lireListe(
      json['lignes'],
      'lignes',
    ).map((l) => LigneTrouvee.fromJson(lireObjet(l))).toList(),
    candidats: lireListe(
      json['candidats'],
      'candidats',
    ).map((c) => Candidat.fromJson(lireObjet(c))).toList(),
  );

  final List<LigneTrouvee> lignes;
  final List<Candidat> candidats;
}
