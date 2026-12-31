import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../app/dependances.dart';
import '../modeles/json.dart';
import '../modeles/proposition.dart';
import '../modeles/reservation.dart';
import '../modeles/service_taxi.dart';
import '../reseau/erreurs.dart';

/// Résultat du terminus (D6 a) : le service remis à vide et les réservations terminées.
class ResultatTerminus {
  const ResultatTerminus(this.service, this.terminees);

  final ServiceTaxi service;
  final List<String> terminees;
}

/// Routes REST du chauffeur (EF-15 à EF-23, EF-26, D1 a, D6 a). Chaque erreur sort en
/// [ErreurApi].
class ChauffeurDepot {
  const ChauffeurDepot(this._dio);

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

  /// D1 a.
  Future<List<Vehicule>> vehicules() => _appel(() async {
    final r = await _dio.get<Object?>('/services/vehicules');
    return lireListe(r.data).map((v) => Vehicule.fromJson(lireObjet(v))).toList();
  });

  /// Service ouvert, ou null (404 « Aucun service ouvert »).
  Future<ServiceTaxi?> serviceCourant() => _appel(() async {
    try {
      final r = await _dio.get<Object?>('/services/courant');
      return ServiceTaxi.fromJson(lireObjet(r.data));
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) return null;
      rethrow;
    }
  });

  /// Réservations actives du service (DEMANDEE, ACCEPTEE, EN_APPROCHE, A_BORD).
  Future<List<Reservation>> reservationsActives() => _appel(() async {
    final r = await _dio.get<Object?>('/services/courant/reservations');
    return lireListe(r.data).map((x) => Reservation.fromJson(lireObjet(x))).toList();
  });

  /// EF-15.
  Future<ServiceTaxi> demarrer({
    required String vehiculeId,
    required String ligneId,
    required int placesLibres,
  }) => _service(
    () => _dio.post<Object?>(
      '/services',
      data: {'vehiculeId': vehiculeId, 'ligneId': ligneId, 'placesLibres': placesLibres},
    ),
  );

  /// EF-23 / RM-13.
  Future<ServiceTaxi> changerLigne(String ligneId) =>
      _service(() => _dio.patch<Object?>('/services/courant/ligne', data: {'ligneId': ligneId}));

  /// EF-18 / RM-02 : +1 (monté) ou −1 (descendu).
  Future<ServiceTaxi> corrigerPlaces(int delta) =>
      _service(() => _dio.patch<Object?>('/services/courant/places', data: {'delta': delta}));

  /// EF-26.
  Future<ServiceTaxi> terminer() => _service(() => _dio.post<Object?>('/services/courant/fin'));

  /// D6 a : tout le monde descend au terminus.
  Future<ResultatTerminus> terminus() => _appel(() async {
    final r = await _dio.post<Object?>('/services/courant/terminus');
    final corps = lireObjet(r.data);
    return ResultatTerminus(
      ServiceTaxi.fromJson(lireObjet(corps['service'], 'service')),
      lireListe(corps['terminees'], 'terminees').cast<String>(),
    );
  });

  /// accepter, refuser, prise-en-charge, depose, absent, abandonner (EF-17, EF-20 à EF-22).
  Future<Reservation> action(String reservationId, ActionChauffeur action) => _appel(() async {
    final r = await _dio.post<Object?>('/reservations/$reservationId/${action.chemin}');
    return Reservation.fromJson(lireObjet(r.data));
  });

  /// EF-87 : clients en attente devant le taxi, du plus proche au plus loin.
  Future<List<ClientEnAttente>> clientsEnAttente() => _appel(() async {
    final r = await _dio.get<Object?>('/services/courant/clients-en-attente');
    return lireListe(
      lireObjet(r.data)['clients'],
      'clients',
    ).map((x) => ClientEnAttente.fromJson(lireObjet(x, 'client en attente'))).toList();
  });

  /// Proposition en attente de réponse, ou null (404).
  Future<PropositionChauffeur?> propositionCourante() => _appel(() async {
    try {
      final r = await _dio.get<Object?>('/services/courant/proposition');
      return PropositionChauffeur.fromJson(lireObjet(r.data));
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) return null;
      rethrow;
    }
  });

  /// EF-88 : bloque les places du client pendant son délai de réponse.
  Future<PropositionChauffeur> proposer(String attenteId) => _appel(() async {
    final r = await _dio.post<Object?>('/propositions', data: {'attenteId': attenteId});
    return PropositionChauffeur.fromJson(lireObjet(r.data));
  });

  Future<PropositionChauffeur> retirerProposition(String id) => _appel(() async {
    final r = await _dio.post<Object?>('/propositions/$id/annuler');
    return PropositionChauffeur.fromJson(lireObjet(r.data));
  });

  Future<ServiceTaxi> _service(Future<Response<Object?>> Function() requete) =>
      _appel(() async => ServiceTaxi.fromJson(lireObjet((await requete()).data)));
}

enum ActionChauffeur {
  accepter('accepter'),
  refuser('refuser'),
  priseEnCharge('prise-en-charge'),
  deposer('depose'),
  absent('absent'),
  abandonner('abandonner');

  const ActionChauffeur(this.chemin);

  final String chemin;
}

final chauffeurDepotProvider = Provider<ChauffeurDepot>(
  (ref) => ChauffeurDepot(ref.watch(dioProvider)),
);
