import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../app/dependances.dart';
import '../modeles/candidat.dart';
import '../modeles/json.dart';
import '../modeles/proposition.dart';
import '../modeles/reservation.dart';
import '../modeles/taxi_disponible.dart';
import '../reseau/erreurs.dart';

/// Motifs de signalement (A2), dans l'ordre d'affichage. Liste fermée côté API.
enum MotifSignalement {
  conduiteDangereuse('CONDUITE_DANGEREUSE'),
  comportement('COMPORTEMENT'),
  tarifNonRespecte('TARIF_NON_RESPECTE'),
  absentAuRendezVous('ABSENT_AU_RENDEZ_VOUS'),
  autre('AUTRE');

  const MotifSignalement(this.api);

  final String api;
}

/// Réponse accompagnée de l'heure du serveur (en-tête HTTP Date), pour le compte à rebours
/// d'une demande sans dépendre de l'horloge du téléphone (D2).
class AvecHeureServeur<T> {
  const AvecHeureServeur(this.valeur, this.heureServeur);

  final T valeur;

  /// Null si l'en-tête manque : l'app retombe alors sur l'heure de réception.
  final DateTime? heureServeur;
}

Json _point(LatLng p) => {'lon': p.longitude, 'lat': p.latitude};

DateTime? _heure(Response<Object?> r) {
  final d = r.headers.value('date');
  if (d == null) return null;
  try {
    return HttpDate.analyser(d);
  } on FormatException {
    return null;
  }
}

/// Routes REST du client (EF-03 à EF-12, A1 à A6). Chaque erreur sort en [ErreurApi].
class ClientDepot {
  const ClientDepot(this._dio);

  final Dio _dio;

  Future<T> _appel<T>(Future<T> Function() f) async {
    try {
      return await f();
    } on DioException catch (e) {
      throw ErreurApi.depuis(e);
    }
  }

  Future<ParametresPublics> parametresPublics() => _appel(() async {
    final r = await _dio.get<Object?>('/parametres/publics');
    return ParametresPublics.fromJson(lireObjet(r.data));
  });

  /// EF-03 / EF-04. nbPlaces vaut 1 : le nombre de places se choisit ensuite (écran 3), dans
  /// la limite des places libres du taxi choisi.
  Future<ResultatRecherche> rechercher({required LatLng position, required LatLng destination}) =>
      _appel(() async {
        final r = await _dio.post<Object?>(
          '/recherches',
          data: {'position': _point(position), 'destination': _point(destination), 'nbPlaces': 1},
        );
        return ResultatRecherche.fromJson(lireObjet(r.data));
      });

  /// EF-84 : taxis de la carte. La position du client n'est pas envoyée. [ouvert] : service dont la
  /// fiche est ouverte, renvoyé même s'il est complet.
  Future<List<TaxiDisponible>> taxisDisponibles({String? ouvert}) => _appel(() async {
    final r = await _dio.get<Object?>('/taxis/disponibles', queryParameters: {'ouvert': ?ouvert});
    return lireListe(
      r.data,
      'taxis',
    ).map((x) => TaxiDisponible.fromJson(lireObjet(x, 'taxi'))).toList();
  });

  /// EF-86 : active ou renouvelle l'attente (« Je cherche un taxi »).
  Future<void> attendre({
    required LatLng position,
    required LatLng destination,
    required int nbPlaces,
  }) => _appel(
    () => _dio.put<Object?>(
      '/attente',
      data: {
        'position': _point(position),
        'destination': _point(destination),
        'nbPlaces': nbPlaces,
      },
    ),
  );

  Future<void> arreterAttente() => _appel(() => _dio.delete<Object?>('/attente'));

  /// EF-89 : proposition en attente de réponse, ou null (404).
  Future<PropositionClient?> propositionCourante() => _appel(() async {
    try {
      final r = await _dio.get<Object?>('/propositions/courante');
      return PropositionClient.fromJson(lireObjet(r.data));
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) return null;
      rethrow;
    }
  });

  /// Oui : l'API renvoie la réservation créée, déjà acceptée.
  Future<Reservation> accepterProposition(String id) => _appel(() async {
    final r = await _dio.post<Object?>('/propositions/$id/accepter');
    return Reservation.fromJson(lireObjet(r.data));
  });

  Future<void> refuserProposition(String id) =>
      _appel(() => _dio.post<Object?>('/propositions/$id/refuser'));

  /// EF-05. [cle] est générée une fois par demande et réutilisée si l'envoi est rejoué (D5c).
  Future<AvecHeureServeur<Reservation>> reserver({
    required String serviceId,
    required int nbPlaces,
    required LatLng priseEnCharge,
    required LatLng depose,
    required String cle,
  }) => _appel(() async {
    final r = await _dio.post<Object?>(
      '/reservations',
      data: {
        'serviceId': serviceId,
        'nbPlaces': nbPlaces,
        'priseEnCharge': _point(priseEnCharge),
        'depose': _point(depose),
        'cleIdempotence': cle,
      },
    );
    return AvecHeureServeur(Reservation.fromJson(lireObjet(r.data)), _heure(r));
  });

  /// Réservation active, ou null (404 « Aucune réservation en cours »).
  Future<AvecHeureServeur<Reservation?>> courante() => _appel(() async {
    try {
      final r = await _dio.get<Object?>('/reservations/courante');
      return AvecHeureServeur(Reservation.fromJson(lireObjet(r.data)), _heure(r));
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) return const AvecHeureServeur(null, null);
      rethrow;
    }
  });

  Future<List<Reservation>> historique() => _appel(() async {
    final r = await _dio.get<Object?>('/reservations');
    return lireListe(r.data).map((x) => Reservation.fromJson(lireObjet(x))).toList();
  });

  Future<Reservation> detail(String id) => _appel(() async {
    final r = await _dio.get<Object?>('/reservations/$id');
    return Reservation.fromJson(lireObjet(r.data));
  });

  Future<Reservation> annuler(String id) => _appel(() async {
    final r = await _dio.post<Object?>('/reservations/$id/annuler');
    return Reservation.fromJson(lireObjet(r.data));
  });

  /// A5 / RM-17 : « Je descends ici ».
  Future<Reservation> descendreIci(String id) => _appel(() async {
    final r = await _dio.patch<Object?>('/reservations/$id/point-depose');
    return Reservation.fromJson(lireObjet(r.data));
  });

  /// A1 / EF-11.
  Future<void> evaluer(String id, int note) =>
      _appel(() => _dio.post<Object?>('/reservations/$id/evaluation', data: {'note': note}));

  /// A2 / EF-12.
  Future<void> signaler(String id, MotifSignalement motif) =>
      _appel(() => _dio.post<Object?>('/reservations/$id/signalement', data: {'motif': motif.api}));
}

/// Lecture de l'en-tête HTTP Date (RFC 7231, « Sun, 13 Dec 2026 18:03:54 GMT »), sans
/// dépendre de dart:io (indisponible sur le web).
abstract final class HttpDate {
  static const _mois = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  static DateTime analyser(String valeur) {
    final m = RegExp(r'^\w{3}, (\d{2}) (\w{3}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$')
        .firstMatch(valeur.trim());
    if (m == null) throw FormatException('En-tête Date invalide : $valeur');
    final mois = _mois.indexOf(m.group(2)!) + 1;
    if (mois == 0) throw FormatException('Mois invalide : $valeur');
    return DateTime.utc(
      int.parse(m.group(3)!),
      mois,
      int.parse(m.group(1)!),
      int.parse(m.group(4)!),
      int.parse(m.group(5)!),
      int.parse(m.group(6)!),
    );
  }
}

final clientDepotProvider = Provider<ClientDepot>((ref) => ClientDepot(ref.watch(dioProvider)));

/// A6 : seuils publics, lus une fois par session.
final parametresPublicsProvider = FutureProvider<ParametresPublics>(
  (ref) => ref.watch(clientDepotProvider).parametresPublics(),
);
