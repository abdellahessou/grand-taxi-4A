import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/modeles/ligne.dart';
import 'package:grand_taxi/modeles/reservation.dart';
import 'package:grand_taxi/modeles/utilisateur.dart';

import '../support/app_client.dart' show reservationApi;

/// Réponse de GET /lignes/:id telle que la renvoie l'API (ST_AsGeoJSON : [lon, lat]).
const detailApi = {
  'id': 'l-1',
  'nom': 'Agdal → Hay Riad',
  'sens': 'ALLER',
  'ville': 'Rabat',
  'longueurM': 7350,
  'tarifDh': 7,
  'tarifNuitDh': null,
  'active': true,
  'trace': {
    'type': 'LineString',
    'coordinates': [
      [-6.8512, 33.9991],
      [-6.8601, 33.9862],
      [-6.8754, 33.9583],
    ],
  },
  'arrets': [
    {
      'id': 'a-2',
      'nom': 'Hay Riad',
      'ordre': 2,
      'abscisseM': 7350,
      'position': {
        'type': 'Point',
        'coordinates': [-6.8754, 33.9583],
      },
    },
    {
      'id': 'a-1',
      'nom': 'Station Agdal',
      'ordre': 1,
      'abscisseM': 0,
      'position': {
        'type': 'Point',
        'coordinates': [-6.8512, 33.9991],
      },
    },
  ],
};

void main() {
  test('LigneDetail : GeoJSON [lon, lat] converti en LatLng(lat, lon), arrêts dans l’ordre', () {
    final l = LigneDetail.fromJson(detailApi);
    expect(l.resume.nom, 'Agdal → Hay Riad');
    expect(l.resume.tarifDh, 7.0);
    expect(l.trace.first.latitude, 33.9991);
    expect(l.trace.first.longitude, -6.8512);
    expect(l.arrets.map((a) => a.nom), ['Station Agdal', 'Hay Riad']);
    expect(l.arrets.last.position.latitude, 33.9583);
  });

  test('LigneDetail : un tracé qui n’est pas une LineString est refusé clairement', () {
    final faux = {
      ...detailApi,
      'trace': {'type': 'Point', 'coordinates': <Object>[]},
    };
    expect(() => LigneDetail.fromJson(faux), throwsA(isA<FormatException>()));
  });

  test('Reservation : vue du chauffeur, sans les points exacts du client (6-E)', () {
    final r = Reservation.fromJson({
      'id': 'r-1',
      'serviceId': 's-1',
      'nbPlaces': 2,
      'etat': 'ACCEPTEE',
      'motifAnnulation': null,
      'priseEnCharge': {'lon': -6.8601, 'lat': 33.9862},
      'depose': {'lon': -6.8754, 'lat': 33.9583},
      'abscissePecM': 912,
      'abscisseDeposeM': 7350,
      'trajetCroise': true,
      'demandeeLe': '2026-12-23T10:00:00.000Z',
      'expireLe': '2026-12-23T10:00:30.000Z',
      'termineeLe': null,
      'numeroTaxi': '142',
      'ligneNom': 'Agdal → Hay Riad',
      'prenomClient': 'Salma',
    });
    expect(r.priseEnCharge.latitude, 33.9862);
    expect(r.prenomClient, 'Salma');
    expect(r.trajetCroise, isTrue);
    expect(r.destinationClient, isNull);
    // Le montant dû est réservé au client (RM-23).
    expect(r.montantDuDh, isNull);
    final client = Reservation.fromJson(reservationApi(etat: 'A_BORD', montantDuDh: 17.5));
    expect(client.montantDuDh, 17.5);
    expect(client.copierAvec(noteDonnee: 4).montantDuDh, 17.5);
  });

  test('Utilisateur : champ manquant ou mal typé refusé avec son nom', () {
    expect(
      () => Utilisateur.fromJson({'id': 'u', 'telephone': '+212600000000', 'role': 3}),
      throwsA(isA<FormatException>().having((e) => e.message, 'message', contains('role'))),
    );
  });

  test('Utilisateur : aller-retour JSON (stockage de la session)', () {
    const u = Utilisateur(id: 'u-1', telephone: '+212610000001', role: 'CLIENT');
    expect(Utilisateur.fromJson(u.toJson()), u);
  });
}
