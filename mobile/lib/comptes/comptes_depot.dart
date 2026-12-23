import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../app/dependances.dart';
import '../modeles/json.dart';
import '../modeles/profil.dart';
import '../reseau/erreurs.dart';

/// Routes du profil et de l'historique du chauffeur (6-A). Chaque erreur sort en [ErreurApi].
class ComptesDepot {
  const ComptesDepot(this._dio);

  final Dio _dio;

  /// Taille d'une page de l'historique (20 par défaut côté API, 50 au plus).
  static const taillePage = 20;

  Future<T> _appel<T>(Future<T> Function() f) async {
    try {
      return await f();
    } on DioException catch (e) {
      throw ErreurApi.depuis(e);
    }
  }

  Future<Profil> profil() => _appel(() async {
    final r = await _dio.get<Object?>('/moi');
    return Profil.fromJson(lireObjet(r.data));
  });

  Future<PageServices> services(int page) => _appel(() async {
    final r = await _dio.get<Object?>(
      '/services',
      queryParameters: {'page': page, 'taille': taillePage},
    );
    return PageServices.fromJson(lireObjet(r.data));
  });

  Future<(ServicePasse, List<ReservationPassee>)> service(String id) => _appel(() async {
    final r = await _dio.get<Object?>('/services/$id');
    final json = lireObjet(r.data);
    return (
      ServicePasse.fromJson(json),
      lireListe(json['reservations']).map((x) => ReservationPassee.fromJson(lireObjet(x))).toList(),
    );
  });
}

final comptesDepotProvider = Provider<ComptesDepot>((ref) => ComptesDepot(ref.watch(dioProvider)));

final profilProvider = FutureProvider.autoDispose<Profil>(
  (ref) => ref.watch(comptesDepotProvider).profil(),
  retry: sansReprise,
);
