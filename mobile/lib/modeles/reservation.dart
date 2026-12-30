import 'package:latlong2/latlong.dart';

import 'json.dart';

/// États du diagramme 03 (etats.ts côté API).
enum EtatReservation {
  demandee('DEMANDEE'),
  acceptee('ACCEPTEE'),
  enApproche('EN_APPROCHE'),
  aBord('A_BORD'),
  terminee('TERMINEE'),
  refusee('REFUSEE'),
  annulee('ANNULEE'),
  expiree('EXPIREE'),
  nonPresentee('NON_PRESENTE');

  const EtatReservation(this.api);

  final String api;

  static EtatReservation depuis(String valeur) => EtatReservation.values.firstWhere(
    (e) => e.api == valeur,
    orElse: () => throw FormatException('État de réservation inconnu : $valeur'),
  );

  /// La réservation engage encore des places (ETATS_ACTIFS côté API).
  bool get active => this == demandee || this == acceptee || this == enApproche || this == aBord;

  /// Avancement dans le cycle de vie : une réservation n'avance que dans ce sens (etats.ts côté
  /// API) et un état final ne change plus. Les états actifs sont déclarés dans l'ordre.
  int get avancement => active ? index : aBord.index + 1;

  /// Le client peut encore annuler (RM-08 : jusqu'à À bord, exclu).
  bool get annulable => this == demandee || this == acceptee || this == enApproche;

  /// Le taxi est suivi sur la carte (ETATS_SUIVI côté API, plus À bord pour l'affichage).
  bool get suivie => this == acceptee || this == enApproche || this == aBord;
}

class TransitionReservation {
  const TransitionReservation({
    required this.de,
    required this.vers,
    required this.acteur,
    required this.horodatage,
  });

  factory TransitionReservation.fromJson(Json json) => TransitionReservation(
    de: json['de'] == null ? null : EtatReservation.depuis(lireChamp<String>(json, 'de')),
    vers: EtatReservation.depuis(lireChamp<String>(json, 'vers')),
    acteur: lireChamp<String>(json, 'acteur'),
    horodatage: DateTime.parse(lireChamp<String>(json, 'horodatage')),
  );

  final EtatReservation? de;
  final EtatReservation vers;
  final String acteur;
  final DateTime horodatage;
}

/// Réservation telle que la renvoie l'API (Reservation dans reservations.service.ts, avec
/// les champs A3).
class Reservation {
  const Reservation({
    required this.id,
    required this.serviceId,
    required this.nbPlaces,
    required this.etat,
    required this.motifAnnulation,
    required this.priseEnCharge,
    required this.depose,
    required this.abscissePecM,
    required this.abscisseDeposeM,
    required this.demandeeLe,
    required this.expireLe,
    required this.termineeLe,
    required this.numeroTaxi,
    required this.ligneNom,
    required this.noteChauffeur,
    required this.noteDonnee,
    this.prenomClient,
    this.immatriculation,
    this.transitions = const [],
    this.trajetCroise = false,
    this.destinationClient,
    this.marcheArriveeM,
    this.montantDuDh,
  });

  factory Reservation.fromJson(Json json) {
    LatLng point(String cle) {
      final p = lireObjet(json[cle], cle);
      return LatLng(lireDouble(p, 'lat'), lireDouble(p, 'lon'));
    }

    final transitions = json['transitions'];
    final destination = json['destinationClient'];
    return Reservation(
      id: lireChamp<String>(json, 'id'),
      serviceId: lireChamp<String>(json, 'serviceId'),
      nbPlaces: lireChamp<num>(json, 'nbPlaces').toInt(),
      etat: EtatReservation.depuis(lireChamp<String>(json, 'etat')),
      motifAnnulation: json['motifAnnulation'] as String?,
      priseEnCharge: point('priseEnCharge'),
      depose: point('depose'),
      abscissePecM: lireChamp<num>(json, 'abscissePecM').round(),
      abscisseDeposeM: lireChamp<num>(json, 'abscisseDeposeM').round(),
      demandeeLe: DateTime.parse(lireChamp<String>(json, 'demandeeLe')),
      expireLe: DateTime.parse(lireChamp<String>(json, 'expireLe')),
      termineeLe: json['termineeLe'] == null
          ? null
          : DateTime.parse(lireChamp<String>(json, 'termineeLe')),
      numeroTaxi: lireChamp<String>(json, 'numeroTaxi'),
      ligneNom: lireChamp<String>(json, 'ligneNom'),
      noteChauffeur: lireDoubleOuNul(json, 'noteChauffeur'),
      noteDonnee: (json['noteDonnee'] as num?)?.toInt(),
      prenomClient: json['prenomClient'] as String?,
      immatriculation: json['immatriculation'] as String?,
      trajetCroise: json['trajetCroise'] == true,
      destinationClient: destination is Map ? point('destinationClient') : null,
      marcheArriveeM: (json['marcheArriveeM'] as num?)?.round(),
      montantDuDh: lireDoubleOuNul(json, 'montantDuDh'),
      transitions: transitions == null
          ? const []
          : lireListe(
              transitions,
              'transitions',
            ).map((t) => TransitionReservation.fromJson(lireObjet(t))).toList(),
    );
  }

  final String id;
  final String serviceId;
  final int nbPlaces;
  final EtatReservation etat;

  /// CLIENT, CHAUFFEUR ou SYSTEME quand l'état est ANNULEE.
  final String? motifAnnulation;
  final LatLng priseEnCharge;
  final LatLng depose;
  final int abscissePecM;
  final int abscisseDeposeM;
  final DateTime demandeeLe;
  final DateTime expireLe;
  final DateTime? termineeLe;
  final String numeroTaxi;
  final String ligneNom;
  final double? noteChauffeur;
  final int? noteDonnee;

  /// Option B (6-A) : prénom du client, envoyé par l'API de l'acceptation à la dépose
  /// seulement (ACCEPTEE, EN_APPROCHE, A_BORD) ; null avant et après.
  final String? prenomClient;

  /// EF-65 (6-D) : immatriculation du taxi, envoyée au client seulement, de l'acceptation à la
  /// dépose ; null avant et après, et toujours null dans l'app chauffeur.
  final String? immatriculation;
  final List<TransitionReservation> transitions;

  /// RM-09 (6-C) : depose est le point de descente sur le tracé ; destinationClient le point
  /// choisi par le client (null avant 6-C), marcheArriveeM la marche qui reste (vol d'oiseau).
  final bool trajetCroise;
  final LatLng? destinationClient;
  final int? marcheArriveeM;

  /// RM-23, EF-79 : montant dû, calculé par l'API (0 avant À bord). Envoyé au client seulement :
  /// null dans l'app chauffeur.
  final double? montantDuDh;

  /// D2 (a) : durée totale de la demande, calculée avec deux heures du serveur.
  Duration get dureeDemande => expireLe.difference(demandeeLe);

  Reservation copierAvec({int? noteDonnee}) => Reservation(
    id: id,
    serviceId: serviceId,
    nbPlaces: nbPlaces,
    etat: etat,
    motifAnnulation: motifAnnulation,
    priseEnCharge: priseEnCharge,
    depose: depose,
    abscissePecM: abscissePecM,
    abscisseDeposeM: abscisseDeposeM,
    demandeeLe: demandeeLe,
    expireLe: expireLe,
    termineeLe: termineeLe,
    numeroTaxi: numeroTaxi,
    ligneNom: ligneNom,
    noteChauffeur: noteChauffeur,
    noteDonnee: noteDonnee ?? this.noteDonnee,
    prenomClient: prenomClient,
    immatriculation: immatriculation,
    transitions: transitions,
    trajetCroise: trajetCroise,
    destinationClient: destinationClient,
    marcheArriveeM: marcheArriveeM,
    montantDuDh: montantDuDh,
  );
}

/// « taxi:position » (PositionDiffusee côté API).
class PositionTaxi {
  const PositionTaxi({
    required this.serviceId,
    required this.position,
    required this.vitesseKmh,
    required this.abscisseM,
    required this.recuLe,
    this.aJour = true,
  });

  factory PositionTaxi.fromJson(Json json) => PositionTaxi(
    serviceId: lireChamp<String>(json, 'serviceId'),
    position: LatLng(lireDouble(json, 'lat'), lireDouble(json, 'lon')),
    vitesseKmh: lireDouble(json, 'vitesse'),
    abscisseM: lireChamp<num>(json, 'abscisse').round(),
    recuLe: DateTime.fromMillisecondsSinceEpoch(lireChamp<num>(json, 'recuLe').toInt()),
    aJour: json['etatPosition'] != 'non_a_jour',
  );

  final String serviceId;
  final LatLng position;
  final double vitesseKmh;
  final int abscisseM;

  /// Heure de réception par le serveur. À comparer seulement à une autre heure du serveur :
  /// l'horloge du téléphone peut être décalée.
  final DateTime recuLe;

  /// Faux si le serveur la jugeait déjà trop vieille (ENF-05, 20 s) en l'envoyant : à la
  /// reconnexion, il renvoie la dernière position connue, même ancienne.
  final bool aJour;
}

/// A6 : GET /parametres/publics.
class ParametresPublics {
  const ParametresPublics({
    required this.corridorM,
    required this.positionMouvementS,
    required this.positionArretS,
    this.arretVitesseKmh = 5,
    this.terminusDistanceM = 300,
    this.marcheMaxM = 500,
    this.stationRayonM = 150,
  });

  factory ParametresPublics.fromJson(Json json) => ParametresPublics(
    corridorM: lireChamp<num>(json, 'corridor_m').toDouble(),
    positionMouvementS: lireChamp<num>(json, 'position_mouvement_s').toInt(),
    positionArretS: lireChamp<num>(json, 'position_arret_s').toInt(),
    arretVitesseKmh: (json['arret_vitesse_kmh'] as num? ?? parDefaut.arretVitesseKmh).toDouble(),
    terminusDistanceM: (json['terminus_distance_m'] as num? ?? parDefaut.terminusDistanceM).toInt(),
    marcheMaxM: (json['marche_max_m'] as num? ?? parDefaut.marcheMaxM).toDouble(),
    stationRayonM: (json['station_rayon_m'] as num? ?? parDefaut.stationRayonM).toDouble(),
  );

  /// Valeurs des migrations 004, 010 et 013, si A6 est injoignable. L'app chauffeur ne
  /// s'en sert qu'en attendant la première réponse : les cadences viennent de l'API (5C).
  static const parDefaut = ParametresPublics(
    corridorM: 300,
    positionMouvementS: 5,
    positionArretS: 15,
  );

  final double corridorM;

  /// ENF-04 : cadence d'envoi de la position du chauffeur, en mouvement et à l'arrêt.
  final int positionMouvementS;
  final int positionArretS;

  /// 5C : en dessous, le taxi est à l'arrêt (cadence, bouton d'abandon).
  final double arretVitesseKmh;

  /// 5C, D6 a : le bouton du terminus n'apparaît qu'à cette distance de la fin du tracé.
  final int terminusDistanceM;

  /// RM-09 (6-C) : une destination est acceptée jusqu'à cette distance d'un tracé.
  final double marcheMaxM;

  /// RM-11 : un client est à la station à moins de cette distance du début de la ligne.
  final double stationRayonM;
}
