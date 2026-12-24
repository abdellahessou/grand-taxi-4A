import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/app/app.dart';
import 'package:grand_taxi/app/dependances.dart';
import 'package:grand_taxi/auth/stockage_jetons.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/temps_reel/client_temps_reel.dart';
import 'package:grand_taxi/temps_reel/temps_reel_providers.dart';

import 'garde.dart';
import 'tuiles.dart';

const _api = String.fromEnvironment('API_URL');
const _pilote = String.fromEnvironment('PILOTE_URL');

/// Banc d'essai : ouvre la vraie app (vrais écrans, vrai GPS, vraie API) et parle au pilote
/// (backend/test/e2e/pilote.ts), qui joue l'autre rôle et lit la base de test.
class Banc {
  Banc(this.saveur);

  final Saveur saveur;
  final Dio _dio = Dio(BaseOptions(baseUrl: _pilote));

  Future<Map<String, dynamic>> commander(
    String nom, [
    Map<String, Object?> params = const {},
  ]) async {
    final r = await _dio.post<Map<String, dynamic>>(
      '/$nom',
      data: params,
      options: Options(validateStatus: (_) => true),
    );
    if (r.statusCode != 200) fail('Pilote, $nom : ${r.data}');
    return r.data!;
  }

  /// À appeler dans setUpAll : la protection, avant d'ouvrir l'app.
  Future<void> verifier() async {
    verifierAdresses(api: _api, pilote: _pilote);
    verifierBase((await commander('identite'))['base']);
  }

  /// Base et session remises à zéro, puis app ouverte et connexion par le vrai écran.
  /// [scenario] prépare la course (taxi ou client simulé) avant l'ouverture de l'app.
  Future<void> connecter(WidgetTester tester, {Future<void> Function()? scenario}) async {
    ignorerErreursDeTuiles();
    final compte = await commander('preparer', {'app': saveur.name});
    await scenario?.call();
    await StockageSecurise().effacer();
    await ouvrirApp(tester);
    final telephone = find.byKey(const Key('champ-telephone'));
    await tester.attendre(telephone);
    await tester.enterText(telephone, compte['telephone'] as String);
    await tester.enterText(
      find.byKey(const Key('champ-mot-de-passe')),
      compte['motDePasse'] as String,
    );
    await tester.toucher(find.byKey(const Key('bouton-connexion')));
  }

  /// App neuve : aucun état gardé en mémoire, seule la session enregistrée reste. Appelée une
  /// seconde fois, elle ferme l'app en cours (socket compris) et la rouvre.
  Future<void> ouvrirApp(WidgetTester tester) => tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [saveurProvider.overrideWithValue(saveur)],
      child: const GrandTaxiApp(),
    ),
  );

  /// Attend que l'app ait vu la coupure du temps réel (false) ou sa reconnexion (true).
  Future<void> attendreTempsReel(WidgetTester tester, {required bool connecte}) =>
      tester.attendreQue(
        () async {
          final app = ProviderScope.containerOf(tester.element(find.byType(GrandTaxiApp)));
          return (app.read(etatTempsReelProvider) == EtatTempsReel.connecte) == connecte;
        },
        quoi: connecte ? 'temps réel reconnecté' : 'temps réel coupé',
        limite: const Duration(seconds: 45),
      );

  /// Dernière réservation, lue dans la base de test.
  Future<Map<String, dynamic>> reservation() => commander('reservation');

  /// Attend que la réservation arrive à [etat] en base, puis la renvoie.
  Future<Map<String, dynamic>> attendreEtat(
    WidgetTester tester,
    String etat, {
    Duration limite = const Duration(seconds: 30),
  }) async {
    late Map<String, dynamic> r;
    await tester.attendreQue(
      () async => (r = await reservation())['etat'] == etat,
      quoi: 'réservation $etat en base',
      limite: limite,
    );
    return r;
  }
}

extension Attentes on WidgetTester {
  /// Attend une condition, sans pause fixe : l'app tourne en temps réel sur l'émulateur.
  Future<void> attendreQue(
    Future<bool> Function() condition, {
    required String quoi,
    Duration limite = const Duration(seconds: 30),
  }) async {
    final fin = DateTime.now().add(limite);
    while (!await condition()) {
      if (DateTime.now().isAfter(fin)) {
        final textes = widgetList<Text>(find.byType(Text)).map((t) => t.data).nonNulls.join(' | ');
        fail('$quoi : rien après ${limite.inSeconds} s. À l’écran : $textes');
      }
      await pump(const Duration(milliseconds: 200));
    }
  }

  Future<void> attendre(Finder f, {Duration limite = const Duration(seconds: 30)}) => attendreQue(
    () async => f.evaluate().isNotEmpty,
    quoi: f.describeMatch(Plurality.many),
    limite: limite,
  );

  Future<void> attendreAbsence(Finder f, {Duration limite = const Duration(seconds: 30)}) =>
      attendreQue(
        () async => f.evaluate().isEmpty,
        quoi: 'disparition de ${f.describeMatch(Plurality.many)}',
        limite: limite,
      );

  /// Laisse l'app vivre (images, minuteurs) pendant une commande longue du pilote.
  Future<void> pendant(Future<Object?> commande) async {
    var finie = false;
    final suivi = commande.whenComplete(() => finie = true);
    while (!finie) {
      await pump(const Duration(milliseconds: 200));
    }
    await suivi;
  }

  /// Attend l'élément, l'amène à l'écran et le touche.
  Future<void> toucher(Finder f) async {
    await attendre(f);
    await ensureVisible(f.last);
    await pump(const Duration(milliseconds: 300));
    await tap(f.last);
    await pump();
  }
}
