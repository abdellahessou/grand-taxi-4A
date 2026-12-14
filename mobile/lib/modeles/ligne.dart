import 'package:latlong2/latlong.dart';

import 'json.dart';

/// GET /lignes : une ligne sans son tracé (LigneResume côté API).
class LigneResume {
  const LigneResume({
    required this.id,
    required this.nom,
    required this.sens,
    required this.longueurM,
    required this.tarifDh,
    this.tarifNuitDh,
  });

  factory LigneResume.fromJson(Json json) => LigneResume(
    id: lireChamp<String>(json, 'id'),
    nom: lireChamp<String>(json, 'nom'),
    sens: lireChamp<String>(json, 'sens'),
    longueurM: lireChamp<num>(json, 'longueurM').round(),
    tarifDh: lireDouble(json, 'tarifDh'),
    tarifNuitDh: lireDoubleOuNul(json, 'tarifNuitDh'),
  );

  final String id;

  /// « Agdal → Hay Riad » : un tracé par sens.
  final String nom;

  /// ALLER ou RETOUR.
  final String sens;
  final int longueurM;
  final double tarifDh;

  /// EF-13 : majoration de nuit, null si la ligne n'en a pas.
  final double? tarifNuitDh;
}

class Arret {
  const Arret({
    required this.id,
    required this.nom,
    required this.ordre,
    required this.position,
    this.abscisseM,
  });

  factory Arret.fromJson(Json json) => Arret(
    id: lireChamp<String>(json, 'id'),
    nom: lireChamp<String>(json, 'nom'),
    ordre: lireChamp<num>(json, 'ordre').toInt(),
    position: pointGeoJson(lireObjet(json['position'], 'arrêt')),
    abscisseM: (json['abscisseM'] as num?)?.round(),
  );

  final String id;
  final String nom;
  final int ordre;
  final LatLng position;

  /// Abscisse sur le tracé (projeter_sur_ligne, 5B-bis) : l'app chauffeur nomme le point de
  /// prise en charge ou de dépose par l'arrêt le plus proche le long de la ligne.
  final int? abscisseM;
}

/// GET /lignes/:id : la ligne avec son tracé (LineString) et ses arrêts dans l'ordre.
class LigneDetail {
  const LigneDetail({required this.resume, required this.trace, required this.arrets});

  factory LigneDetail.fromJson(Json json) {
    final trace = lireObjet(json['trace'], 'tracé');
    if (trace['type'] != 'LineString') {
      throw FormatException('Tracé : LineString attendu, reçu ${trace['type']}');
    }
    final arrets =
        lireListe(
            json['arrets'],
            'arrêts',
          ).map((a) => Arret.fromJson(lireObjet(a, 'arrêt'))).toList()
          ..sort((a, b) => a.ordre.compareTo(b.ordre));
    return LigneDetail(
      resume: LigneResume.fromJson(json),
      trace: lireListe(trace['coordinates'], 'tracé').map(coordonnee).toList(),
      arrets: arrets,
    );
  }

  final LigneResume resume;
  final List<LatLng> trace;
  final List<Arret> arrets;
}

/// GeoJSON écrit [longitude, latitude] ; latlong2 attend (latitude, longitude).
LatLng coordonnee(Object? brut) {
  final c = lireListe(brut, 'coordonnée');
  if (c.length < 2 || c[0] is! num || c[1] is! num) {
    throw FormatException('Coordonnée invalide : $c');
  }
  return LatLng((c[1] as num).toDouble(), (c[0] as num).toDouble());
}

LatLng pointGeoJson(Json json) {
  if (json['type'] != 'Point') throw FormatException('Point attendu, reçu ${json['type']}');
  return coordonnee(json['coordinates']);
}
