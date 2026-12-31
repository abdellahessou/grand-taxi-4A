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
/// Attente en minutes entières, arrondie au-dessus : au moins 1 min.
int minutesAttente(int etaS) => (etaS / 60).ceil().clamp(1, 999);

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
    this.trajetCroise = false,
    this.marcheDepartM = 0,
    this.marcheArriveeM = 0,
    this.pointDescente,
  });

  factory Candidat.fromJson(Json json) {
    final p = lireObjet(json['position'], 'position du taxi');
    final descente = json['pointDescente'];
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
      // RM-09 (6-C) : trajet croisé et marches à vol d'oiseau (HR-20) ; absents d'une API
      // antérieure à 6-C, d'où les valeurs par défaut.
      trajetCroise: json['trajetCroise'] == true,
      marcheDepartM: (json['marcheDepartM'] as num? ?? 0).round(),
      marcheArriveeM: (json['marcheArriveeM'] as num? ?? 0).round(),
      pointDescente: descente is Map
          ? LatLng(lireDouble(lireObjet(descente), 'lat'), lireDouble(lireObjet(descente), 'lon'))
          : null,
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

  /// RM-09 : descente à plus de corridor_m de la destination, fin à pied.
  final bool trajetCroise;
  final int marcheDepartM;
  final int marcheArriveeM;
  final LatLng? pointDescente;

  /// Marche totale (départ et arrivée) en minutes, à 1,2 m/s (HR-20) ; 0 sous 100 m.
  int get marcheMin {
    final m = marcheDepartM + marcheArriveeM;
    return m < 100 ? 0 : (m / 1.2 / 60).ceil();
  }

  /// ETA arrondie à la minute supérieure, au moins 1 (« 0 min » ne veut rien dire).
  int get etaMin => minutesAttente(etaS);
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
