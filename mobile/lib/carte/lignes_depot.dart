import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../app/dependances.dart';
import '../modeles/json.dart';
import '../modeles/ligne.dart';
import '../reseau/erreurs.dart';

/// Lignes actives avec leur tracé. GET /lignes ne renvoie pas les tracés : un appel
/// GET /lignes/:id par ligne, en parallèle (4 lignes en V1).
class LignesDepot {
  const LignesDepot(this._dio);

  final Dio _dio;

  Future<List<LigneDetail>> toutes() async {
    try {
      final liste = await _dio.get<Object?>('/lignes');
      final resumes = lireListe(
        liste.data,
        'lignes',
      ).map((l) => LigneResume.fromJson(lireObjet(l)));
      final details = await Future.wait(
        resumes.map((l) async {
          final r = await _dio.get<Object?>('/lignes/${l.id}');
          return LigneDetail.fromJson(lireObjet(r.data, 'ligne'));
        }),
      );
      return details..sort((a, b) => a.resume.nom.compareTo(b.resume.nom));
    } on DioException catch (e) {
      throw ErreurApi.depuis(e);
    }
  }
}

final lignesDepotProvider = Provider<LignesDepot>((ref) => LignesDepot(ref.watch(dioProvider)));

final lignesProvider = FutureProvider<List<LigneDetail>>(
  (ref) => ref.watch(lignesDepotProvider).toutes(),
);
