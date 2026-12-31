import 'package:latlong2/latlong.dart';

import 'json.dart';

/// EF-88 : états d'une proposition du chauffeur. Une fois fermée, elle ne change plus.
enum EtatProposition {
  enAttente('EN_ATTENTE'),
  acceptee('ACCEPTEE'),
  refusee('REFUSEE'),
  expiree('EXPIREE'),
  annulee('ANNULEE');

  const EtatProposition(this.api);

  final String api;

  static EtatProposition depuis(String valeur) => values.firstWhere(
    (e) => e.api == valeur,
    orElse: () => throw FormatException('État de proposition inconnu : $valeur'),
  );
}

LatLng _point(Json json, String cle) {
  final p = lireObjet(json[cle], cle);
  return LatLng(lireDouble(p, 'lat'), lireDouble(p, 'lon'));
}

/// EF-89 : proposition vue par le client. L'API n'envoie ni le nom du chauffeur ni
/// l'immatriculation avant l'accord (EF-65).
class PropositionClient {
  const PropositionClient({
    required this.id,
    required this.etat,
    required this.nbPlaces,
    required this.expireDansS,
    required this.dureeS,
    required this.numeroTaxi,
    required this.ligneNom,
    required this.noteChauffeur,
    required this.tarifPlaceDh,
    required this.tarifNuit,
    required this.montantDh,
    required this.marcheDepartM,
    required this.arretDescente,
    required this.etaS,
  });

  factory PropositionClient.fromJson(Json json) => PropositionClient(
    id: lireChamp<String>(json, 'id'),
    etat: EtatProposition.depuis(lireChamp<String>(json, 'etat')),
    nbPlaces: lireChamp<num>(json, 'nbPlaces').toInt(),
    expireDansS: lireChamp<num>(json, 'expireDansS').toInt(),
    dureeS: lireChamp<num>(json, 'dureeS').toInt(),
    numeroTaxi: lireChamp<String>(json, 'numeroTaxi'),
    ligneNom: lireChamp<String>(json, 'ligneNom'),
    noteChauffeur: lireDoubleOuNul(json, 'noteChauffeur'),
    tarifPlaceDh: lireDouble(json, 'tarifPlaceDh'),
    tarifNuit: lireChamp<bool>(json, 'tarifNuit'),
    montantDh: lireDouble(json, 'montantDh'),
    marcheDepartM: (json['marcheDepartM'] as num?)?.toInt(),
    arretDescente: json['arretDescente'] as String?,
    etaS: (json['etaS'] as num?)?.toInt(),
  );

  final String id;
  final EtatProposition etat;
  final int nbPlaces;

  /// Temps restant compté par le serveur : l'horloge du téléphone peut être décalée.
  final int expireDansS;
  final int dureeS;
  final String numeroTaxi;
  final String ligneNom;
  final double? noteChauffeur;

  /// RM-30 : tarif annoncé, gardé par la réservation même si celui de la ligne change.
  final double tarifPlaceDh;
  final bool tarifNuit;
  final double montantDh;
  final int? marcheDepartM;
  final String? arretDescente;

  /// Temps d'arrivée du taxi estimé par le serveur à la proposition ; null s'il n'est pas connu.
  final int? etaS;
}

/// EF-88 : proposition vue par le chauffeur, sans rien sur l'identité du client.
class PropositionChauffeur {
  const PropositionChauffeur({
    required this.id,
    required this.etat,
    required this.nbPlaces,
    required this.expireDansS,
    required this.pointMontee,
    required this.abscisseMonteeM,
    required this.arretDescente,
  });

  factory PropositionChauffeur.fromJson(Json json) => PropositionChauffeur(
    id: lireChamp<String>(json, 'id'),
    etat: EtatProposition.depuis(lireChamp<String>(json, 'etat')),
    nbPlaces: lireChamp<num>(json, 'nbPlaces').toInt(),
    expireDansS: lireChamp<num>(json, 'expireDansS').toInt(),
    pointMontee: _point(json, 'pointMontee'),
    abscisseMonteeM: lireChamp<num>(json, 'abscisseMonteeM').toInt(),
    arretDescente: json['arretDescente'] as String?,
  );

  final String id;
  final EtatProposition etat;
  final int nbPlaces;
  final int expireDansS;
  final LatLng pointMontee;
  final int abscisseMonteeM;
  final String? arretDescente;
}

/// EF-87 : client en attente sur la carte du chauffeur. Le point de montée est sur le tracé :
/// l'API n'envoie jamais la position exacte, ni le nom, ni le téléphone.
class ClientEnAttente {
  const ClientEnAttente({
    required this.attenteId,
    required this.nbPlaces,
    required this.pointMontee,
    required this.abscisseMonteeM,
    required this.distanceM,
    required this.arretDescente,
    required this.bloqueStation,
  });

  factory ClientEnAttente.fromJson(Json json) => ClientEnAttente(
    attenteId: lireChamp<String>(json, 'attenteId'),
    nbPlaces: lireChamp<num>(json, 'nbPlaces').toInt(),
    pointMontee: _point(json, 'pointMontee'),
    abscisseMonteeM: lireChamp<num>(json, 'abscisseMonteeM').toInt(),
    distanceM: lireChamp<num>(json, 'distanceM').toInt(),
    arretDescente: json['arretDescente'] as String?,
    bloqueStation: json['blocage'] == 'STATION',
  );

  /// Identifiant de l'attente, pas du client.
  final String attenteId;
  final int nbPlaces;
  final LatLng pointMontee;
  final int abscisseMonteeM;

  /// Distance le long du tracé, depuis le taxi.
  final int distanceM;
  final String? arretDescente;

  /// RM-11 : le taxi est à la station et ce client est ailleurs.
  final bool bloqueStation;
}
