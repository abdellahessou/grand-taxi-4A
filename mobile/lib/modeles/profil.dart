import 'json.dart';
import 'reservation.dart';

/// GET /moi (EF-55, EF-56). Jamais le CIN : l'API ne l'envoie pas aux apps (RM-21).
class Profil {
  const Profil({
    required this.role,
    required this.telephone,
    required this.prenom,
    required this.nom,
    required this.creeLe,
    required this.nombreCourses,
    this.chauffeur,
  });

  factory Profil.fromJson(Json json) {
    final ch = json['chauffeur'];
    return Profil(
      role: lireChamp<String>(json, 'role'),
      telephone: lireChamp<String>(json, 'telephone'),
      prenom: json['prenom'] as String?,
      nom: json['nom'] as String?,
      creeLe: DateTime.parse(lireChamp<String>(json, 'creeLe')),
      nombreCourses: lireChamp<int>(json, 'nombreCourses'),
      chauffeur: ch == null ? null : ProfilChauffeur.fromJson(lireObjet(ch, 'chauffeur')),
    );
  }

  final String role;
  final String telephone;
  final String? prenom;
  final String? nom;
  final DateTime creeLe;

  /// Réservations terminées : faites (client) ou transportées (chauffeur).
  final int nombreCourses;
  final ProfilChauffeur? chauffeur;

  String get nomComplet => [prenom, nom].whereType<String>().join(' ');
}

class ProfilChauffeur {
  const ProfilChauffeur({this.noteMoyenne, this.permisFin, this.vehicule});

  factory ProfilChauffeur.fromJson(Json json) {
    final v = json['vehicule'];
    return ProfilChauffeur(
      noteMoyenne: lireDoubleOuNul(json, 'noteMoyenne'),
      permisFin: json['permisFin'] as String?,
      vehicule: v == null ? null : VehiculeProfil.fromJson(lireObjet(v, 'vehicule')),
    );
  }

  final double? noteMoyenne;

  /// Fin du permis de confiance, AAAA-MM-JJ.
  final String? permisFin;
  final VehiculeProfil? vehicule;
}

class VehiculeProfil {
  const VehiculeProfil({
    required this.numeroTaxi,
    required this.immatriculation,
    required this.agrementFin,
  });

  factory VehiculeProfil.fromJson(Json json) => VehiculeProfil(
    numeroTaxi: lireChamp<String>(json, 'numeroTaxi'),
    immatriculation: lireChamp<String>(json, 'immatriculation'),
    agrementFin: lireChamp<String>(json, 'agrementFin'),
  );

  final String numeroTaxi;
  final String immatriculation;
  final String agrementFin;
}

/// EF-57 : un service terminé, dans l'historique du chauffeur.
class ServicePasse {
  const ServicePasse({
    required this.id,
    required this.debut,
    required this.fin,
    required this.dureeS,
    required this.ligneNom,
    required this.numeroTaxi,
    required this.courses,
    required this.places,
  });

  factory ServicePasse.fromJson(Json json) => ServicePasse(
    id: lireChamp<String>(json, 'id'),
    debut: DateTime.parse(lireChamp<String>(json, 'debut')),
    fin: DateTime.parse(lireChamp<String>(json, 'fin')),
    dureeS: lireChamp<int>(json, 'dureeS'),
    ligneNom: lireChamp<String>(lireObjet(json['ligne'], 'ligne'), 'nom'),
    numeroTaxi: lireChamp<String>(json, 'numeroTaxi'),
    courses: lireChamp<int>(json, 'courses'),
    places: lireChamp<int>(json, 'places'),
  );

  final String id;
  final DateTime debut;
  final DateTime fin;
  final int dureeS;
  final String ligneNom;
  final String numeroTaxi;
  final int courses;
  final int places;
}

/// EF-58 : réservation d'un service passé. Aucune donnée du client (ni prénom ni téléphone).
class ReservationPassee {
  const ReservationPassee({
    required this.id,
    required this.demandeeLe,
    required this.nbPlaces,
    required this.etat,
    required this.trajetCroise,
  });

  factory ReservationPassee.fromJson(Json json) => ReservationPassee(
    id: lireChamp<String>(json, 'id'),
    demandeeLe: DateTime.parse(lireChamp<String>(json, 'demandeeLe')),
    nbPlaces: lireChamp<int>(json, 'nbPlaces'),
    etat: EtatReservation.depuis(lireChamp<String>(json, 'etat')),
    trajetCroise: json['trajetCroise'] == true,
  );

  final String id;
  final DateTime demandeeLe;
  final int nbPlaces;
  final EtatReservation etat;
  final bool trajetCroise;
}

class PageServices {
  const PageServices({required this.elements, required this.page, required this.total});

  factory PageServices.fromJson(Json json) => PageServices(
    elements: lireListe(json['elements']).map((e) => ServicePasse.fromJson(lireObjet(e))).toList(),
    page: lireChamp<int>(json, 'page'),
    total: lireChamp<int>(json, 'total'),
  );

  final List<ServicePasse> elements;
  final int page;
  final int total;
}
