import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/auth/session.dart';
import 'package:grand_taxi/notifications/service_push.dart';

import '../support/app_client.dart';
import '../support/doublures.dart';

/// FCM simulé : jeton, renouvellement, notifications touchées.
class PushSimule implements ServicePush {
  PushSimule({this.disponible = true});

  final bool disponible;
  String jetonCourant = 'fcm:jeton-1/a+b';
  final renouvellements = StreamController<String>.broadcast();
  final touchees = StreamController<Map<String, String>>.broadcast();
  int oublis = 0;

  @override
  Future<bool> demarrer() async => disponible;

  @override
  Future<String?> jeton() async => jetonCourant;

  @override
  Stream<String> get jetonRenouvele => renouvellements.stream;

  @override
  Stream<Map<String, String>> get ouvertures => touchees.stream;

  @override
  Future<void> oublierJeton() async => oublis++;
}

/// Partie 5E (D5 a, D6 a) : enregistrement du jeton FCM, appui sur une notification,
/// retrait du jeton à la déconnexion.
void main() {
  late AppClientSimulee app;
  late PushSimule push;
  var enLigne = true;

  ReponseSimulee serveur(RequestOptions r) {
    if (!enLigne && r.path.startsWith('/appareils')) coupureReseau(r);
    return switch ((r.method, r.path)) {
      ('GET', '/lignes') => const ReponseSimulee(200, [ligneApi]),
      ('GET', '/parametres/publics') => const ReponseSimulee(200, {'corridor_m': 300}),
      ('GET', '/reservations/courante') => const ReponseSimulee(404, {'message': 'Aucune'}),
      ('POST', '/appareils') => ReponseSimulee(201, {'id': 'a-1', ...r.data as Map}),
      ('DELETE', _) when r.path.startsWith('/appareils/') => const ReponseSimulee(204),
      ('POST', '/auth/deconnexion') => const ReponseSimulee(204),
      _ => const ReponseSimulee(404),
    };
  }

  List<RequestOptions> appels(String methode, String debut) =>
      app.api.requetes.where((r) => r.method == methode && r.path.startsWith(debut)).toList();

  setUp(() {
    enLigne = true;
    push = PushSimule();
    app = AppClientSimulee(serveur)..push = push;
  });

  testWidgets('session ouverte : le jeton est envoyé à POST /appareils', (tester) async {
    await app.demarrer(tester);
    final envois = appels('POST', '/appareils');
    expect(envois, hasLength(1));
    expect(envois.single.data, {'jetonFcm': 'fcm:jeton-1/a+b', 'plateforme': 'android'});
    expect(bearer(envois.single), 'acces-1');
  });

  testWidgets('jeton renouvelé par FCM : renvoyé à l’API', (tester) async {
    await app.demarrer(tester);
    push.renouvellements.add('fcm:jeton-2');
    await tester.pumpAndSettle();
    expect(appels('POST', '/appareils').last.data, {
      'jetonFcm': 'fcm:jeton-2',
      'plateforme': 'android',
    });
  });

  testWidgets('notification touchée : la réservation courante est relue', (tester) async {
    await app.demarrer(tester);
    final avant = app.api.nombre('/reservations/courante');
    push.touchees.add({'reservationId': 'r-1', 'etat': 'ACCEPTEE', 'numeroTaxi': '142'});
    await tester.pumpAndSettle();
    expect(app.api.nombre('/reservations/courante'), avant + 1);
  });

  testWidgets('déconnexion : DELETE /appareils/:jeton (encodé) avant de révoquer le refresh', (
    tester,
  ) async {
    await app.demarrer(tester);
    // Pas d'await : le temps est simulé, pumpAndSettle fait avancer la déconnexion.
    unawaited(app.container.read(sessionProvider.notifier).deconnecter());
    await tester.pumpAndSettle();
    final chemins = app.api.requetes.map((r) => '${r.method} ${r.path}').toList();
    final suppression = chemins.indexOf('DELETE /appareils/fcm%3Ajeton-1%2Fa%2Bb');
    expect(suppression, isNonNegative);
    expect(suppression, lessThan(chemins.indexOf('POST /auth/deconnexion')));
    expect(bearer(appels('DELETE', '/appareils/').single), 'acces-1');
    expect(push.oublis, 1);
    expect(app.container.read(sessionProvider), isA<SessionDeconnectee>());
  });

  testWidgets('sans Firebase (APK sans google-services.json) : aucun appel', (tester) async {
    app.push = PushSimule(disponible: false);
    await app.demarrer(tester);
    expect(appels('POST', '/appareils'), isEmpty);
    // Pas d'await : le temps est simulé, pumpAndSettle fait avancer la déconnexion.
    unawaited(app.container.read(sessionProvider.notifier).deconnecter());
    await tester.pumpAndSettle();
    expect(appels('DELETE', '/appareils'), isEmpty);
  });

  testWidgets('hors ligne : pas d’erreur, et rien à retirer à la déconnexion', (tester) async {
    enLigne = false;
    await app.demarrer(tester);
    expect(appels('POST', '/appareils'), hasLength(1));
    // Pas d'await : le temps est simulé, pumpAndSettle fait avancer la déconnexion.
    unawaited(app.container.read(sessionProvider.notifier).deconnecter());
    await tester.pumpAndSettle();
    expect(appels('DELETE', '/appareils'), isEmpty);
    expect(app.container.read(sessionProvider), isA<SessionDeconnectee>());
  });
}
