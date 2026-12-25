import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/temps_reel/client_temps_reel.dart';

/// ENF-06, avec le vrai socket.io. Pendant une coupure, une tentative peut rester sans réponse
/// ni erreur. L'app doit l'abandonner et recommencer en moins de 10 s.
void main() {
  test('tentative sans réponse : abandonnée, puis nouvel essai en moins de 10 s', () async {
    // Serveur muet : il accepte la connexion et ne répond jamais.
    final serveur = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
    final arrivees = <DateTime>[];
    final seconde = Completer<void>();
    final connexions = <Socket>[];
    serveur.listen((s) {
      connexions.add(s);
      s.listen((_) {}, onError: (_) {});
      arrivees.add(DateTime.now());
      if (arrivees.length == 2) seconde.complete();
    });
    final prise = priseSocketIo('http://127.0.0.1:${serveur.port}', () async => const {});
    addTearDown(() async {
      prise.fermer();
      for (final s in connexions) {
        s.destroy();
      }
      await serveur.close();
    });

    prise.connecter();
    await seconde.future.timeout(const Duration(seconds: 15));
    expect(arrivees[1].difference(arrivees[0]), lessThan(const Duration(seconds: 10)));
  }, timeout: const Timeout(Duration(seconds: 30)));
}
