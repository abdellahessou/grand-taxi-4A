import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/client/client_depot.dart';
import 'package:grand_taxi/client/geometrie.dart';
import 'package:grand_taxi/modeles/candidat.dart';
import 'package:grand_taxi/modeles/ligne.dart';
import 'package:grand_taxi/modeles/reservation.dart';
import 'package:latlong2/latlong.dart';

import '../support/app_client.dart';

/// Ligne droite nord → sud le long de la longitude [lon], de 34,00 à 33,95 (≈ 5,56 km).
LigneDetail ligneNordSud(String id, double lon, {bool versLeNord = false}) {
  final a = LatLng(34.0, lon), b = LatLng(33.95, lon);
  return LigneDetail(
    resume: LigneResume(id: id, nom: id, sens: 'ALLER', longueurM: 5560, tarifDh: 7),
    trace: versLeNord ? [b, a] : [a, b],
    arrets: const [],
  );
}

void main() {
  group('projeter', () {
    final ligne = ligneNordSud('L', -6.85);

    test('un point à 100 m à l’est est ramené sur le tracé, à la bonne abscisse', () {
      // 0,001° de longitude ≈ 92 m à cette latitude ; 0,01° de latitude ≈ 1 112 m.
      final p = projeter(const LatLng(33.99, -6.849), ligne.trace);
      expect(p.distanceM, closeTo(92, 2));
      expect(p.abscisseM, closeTo(1112, 5));
      expect(p.point.longitude, closeTo(-6.85, 1e-9));
      expect(p.point.latitude, closeTo(33.99, 1e-9));
    });

    test('au-delà d’une extrémité, la projection reste sur l’extrémité', () {
      final p = projeter(const LatLng(34.01, -6.85), ligne.trace);
      expect(p.abscisseM, 0);
      expect(p.distanceM, closeTo(1112, 5));
    });

    test('distanceM : 0,01° de latitude ≈ 1 112 m', () {
      expect(distanceM(const LatLng(34, -6.85), const LatLng(33.99, -6.85)), closeTo(1112, 2));
    });
  });

  group('ramenerSurLigne (D1 b, point 4)', () {
    // Deux lignes parallèles à 460 m l’une de l’autre, de sens opposés.
    final sud = ligneNordSud('Sud', -6.85);
    final nord = ligneNordSud('Nord', -6.855, versLeNord: true);
    const depart = LatLng(33.99, -6.8525); // entre les deux, à ≈ 230 m de chacune

    test('garde la ligne où la destination est après le départ, même si une autre est plus '
        'proche de l’appui', () {
      // Appui au sud du départ, plus près de « Nord » (qui va vers le nord : destination
      // avant le départ) que de « Sud ».
      final d = ramenerSurLigne(
        appui: const LatLng(33.97, -6.8528), // ≈ 258 m de « Sud », ≈ 203 m de « Nord »
        depart: depart,
        lignes: [sud, nord],
        corridorM: 300,
      );
      expect(d!.ligne.resume.id, 'Sud');
      expect(d.projection.point.longitude, closeTo(-6.85, 1e-9));
    });

    test('sans ligne utile depuis le départ : repli sur le tracé le plus proche', () {
      final d = ramenerSurLigne(
        appui: const LatLng(33.97, -6.854),
        depart: const LatLng(33.99, -6.80), // loin de toute ligne
        lignes: [sud, nord],
        corridorM: 300,
      );
      expect(d!.ligne.resume.id, 'Nord');
    });

    test('RM-09 (6-C) : appui accepté jusqu’à marche_max_m, refusé au-delà', () {
      // Appui à ≈ 370 m à l’est de « Sud » (−6.85) : hors corridor, dans la marche maximale.
      const appui = LatLng(33.97, -6.846);
      expect(
        ramenerSurLigne(appui: appui, depart: depart, lignes: [sud, nord], corridorM: 300),
        isNull,
      );
      final d = ramenerSurLigne(
        appui: appui,
        depart: depart,
        lignes: [sud, nord],
        corridorM: 300,
        marcheMaxM: 500,
      );
      expect(d!.ligne.resume.id, 'Sud');
      expect(d.projection.distanceM, closeTo(370, 15));
      expect(
        ramenerSurLigne(
          appui: const LatLng(33.97, -6.843),
          depart: depart,
          lignes: [sud, nord],
          corridorM: 300,
          marcheMaxM: 500,
        ),
        isNull,
      );
    });

    test('appui à plus de corridor_m de tout tracé : refusé', () {
      final d = ramenerSurLigne(
        appui: const LatLng(33.97, -6.83), // ≈ 1,8 km à l’est
        depart: depart,
        lignes: [sud, nord],
        corridorM: 300,
      );
      expect(d, isNull);
    });
  });

  group('estimerArrivee (D4 a)', () {
    test('distance le long du tracé ÷ vitesse', () {
      final d = estimerArrivee(abscisseTaxiM: 1000, abscissePecM: 2500, vitesseKmh: 36);
      expect(d, const Duration(seconds: 150)); // 1 500 m à 10 m/s
    });

    test('plancher de 15 km/h pour un taxi arrêté', () {
      final d = estimerArrivee(abscisseTaxiM: 1000, abscissePecM: 1250, vitesseKmh: 0);
      expect(d, const Duration(seconds: 60)); // 250 m à 4,17 m/s
    });

    test('taxi au point ou au-delà : pas d’estimation', () {
      expect(estimerArrivee(abscisseTaxiM: 2500, abscissePecM: 2500, vitesseKmh: 30), isNull);
    });
  });

  test('HttpDate : en-tête Date du serveur', () {
    expect(
      HttpDate.analyser('Sun, 13 Dec 2026 10:00:05 GMT'),
      DateTime.utc(2026, 12, 13, 10, 0, 5),
    );
    expect(() => HttpDate.analyser('hier'), throwsFormatException);
  });

  group('modèles 5B', () {
    test('Candidat : trajetCroise absent = faux ; marches lues (RM-09, 6-C)', () {
      expect(Candidat.fromJson(candidatApi()).trajetCroise, isFalse);
      final croise = Candidat.fromJson(candidatApi(trajetCroise: true, marcheArriveeM: 420));
      expect(croise.trajetCroise, isTrue);
      // (40 + 420) m à 1,2 m/s = 383 s → 7 min.
      expect(croise.marcheMin, 7);
      // Sous 100 m de marche en tout : rien à afficher.
      expect(Candidat.fromJson(candidatApi()).marcheMin, 0);
      final c = Candidat.fromJson(candidatApi(etaS: 61));
      expect(c.etaMin, 2);
      expect(c.noteChauffeur, 4.6);
    });

    test('Reservation : champs A3 et durée de la demande', () {
      final r = Reservation.fromJson(reservationApi(noteDonnee: 4));
      expect(r.numeroTaxi, '142');
      expect(r.ligneNom, 'Agdal → Hay Riad');
      expect(r.noteChauffeur, 4.6);
      expect(r.noteDonnee, 4);
      expect(r.dureeDemande, const Duration(seconds: 30));
      expect(r.etat.annulable, isTrue);
    });

    test('Reservation : état inconnu refusé clairement', () {
      expect(
        () => Reservation.fromJson(reservationApi(etat: 'VOLATILISEE')),
        throwsFormatException,
      );
    });
  });
}
