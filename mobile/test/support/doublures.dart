import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/position/service_position.dart';
import 'package:grand_taxi/temps_reel/client_temps_reel.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

/// Réponse simulée de l'API.
class ReponseSimulee {
  const ReponseSimulee(this.statut, [this.corps, this.entetes = const {}]);

  final int statut;
  final Object? corps;

  /// En-têtes en plus du Content-Type (ex. Date, pour le compte à rebours).
  final Map<String, String> entetes;
}

typedef Serveur = FutureOr<ReponseSimulee> Function(RequestOptions requete);

/// Adaptateur HTTP de Dio qui répond sans réseau. Garde chaque requête reçue, avec son
/// en-tête Authorization, pour vérifier ce que le client a envoyé.
class ApiSimulee implements HttpClientAdapter {
  ApiSimulee(this.serveur);

  Serveur serveur;
  final requetes = <RequestOptions>[];

  /// (chemin, jeton) au moment de l'envoi : Dio réutilise le même RequestOptions quand il
  /// rejoue une requête, donc requetes[i].headers montre l'en-tête de la dernière tentative.
  final envois = <(String, String?)>[];

  int nombre(String chemin) => requetes.where((r) => r.path == chemin).length;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requetes.add(options);
    envois.add((options.path, bearer(options)));
    final r = await serveur(options);
    return ResponseBody.fromString(
      r.corps == null ? '' : jsonEncode(r.corps),
      r.statut,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
        for (final e in r.entetes.entries) e.key: [e.value],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Coupure réseau : Dio lève une DioException de type connectionError.
Never coupureReseau(RequestOptions r) =>
    throw DioException.connectionError(requestOptions: r, reason: 'réseau simulé coupé');

String? bearer(RequestOptions r) =>
    (r.headers['Authorization'] as String?)?.replaceFirst('Bearer ', '');

Map<String, Object?> corpsConnexion({
  String role = 'CLIENT',
  String acces = 'acces-1',
  String refresh = 'refresh-1',
}) => {
  'utilisateur': {'id': 'u-1', 'telephone': '+212610000001', 'role': role},
  'jetons': {'acces': acces, 'refresh': refresh, 'accesExpireDansS': 900},
};

/// Socket simulé : le test joue le rôle du serveur socket.io.
class PriseSimulee implements PriseSocket {
  PriseSimulee(this.authentifier);

  final Future<Map<String, String>> Function() authentifier;
  final _traitements = <String, List<void Function(Object?)>>{};
  final _tout = <void Function(String, Object?)>[];

  /// Jeton présenté à chaque tentative de connexion.
  final jetonsPresentes = <String>[];
  bool ferme = false;

  /// Que doit répondre le « serveur » à la poignée de main ?
  bool Function(String jeton) accepter = (_) => true;

  @override
  void connecter() {
    unawaited(() async {
      final auth = await authentifier();
      final jeton = auth['token'] ?? '';
      jetonsPresentes.add(jeton);
      if (ferme) return;
      if (accepter(jeton)) {
        emettre('connect');
      } else {
        emettre('connect_error', {'message': 'Jeton invalide ou expiré'});
      }
    }());
  }

  @override
  void fermer() => ferme = true;

  @override
  void sur(String evenement, void Function(Object? donnees) traitement) =>
      (_traitements[evenement] ??= []).add(traitement);

  @override
  void surTout(void Function(String evenement, Object? donnees) traitement) =>
      _tout.add(traitement);

  /// 5C : accusés des émissions du client (positions). Par défaut : position acceptée.
  final emissions = <(String, Object?)>[];
  FutureOr<Object?> Function(String evenement, Object? donnees) accuser = (_, _) => {
    'ok': true,
    'abscisse': 0,
    'aLaStation': false,
  };

  @override
  Future<Object?> emettreAvecAccuse(String evenement, Object? donnees, Duration delai) async {
    emissions.add((evenement, donnees));
    return accuser(evenement, donnees);
  }

  /// Événement réservé de socket.io (connect, disconnect, connect_error).
  void emettre(String evenement, [Object? donnees]) {
    for (final t in _traitements[evenement] ?? const <void Function(Object?)>[]) {
      t(donnees);
    }
  }

  /// Événement applicatif poussé par l'API (taxi:position…).
  void pousser(String evenement, Object? donnees) {
    for (final t in _tout) {
      t(evenement, donnees);
    }
  }

  /// L'API envoie « jeton:expire » puis ferme la connexion (temps-reel.gateway.ts).
  void expirer() {
    pousser('jeton:expire', null);
    emettre('disconnect', 'io server disconnect');
  }
}

/// Fabrique qui garde la dernière prise créée.
class FabriqueSimulee {
  PriseSimulee? derniere;

  PriseSocket call(String url, Future<Map<String, String>> Function() authentifier) =>
      derniere = PriseSimulee(authentifier);
}

/// Laisse s'exécuter les futures en attente (microtâches et timers à zéro).
Future<void> laisserPasser([int tours = 10]) async {
  for (var i = 0; i < tours; i++) {
    await Future<void>.delayed(Duration.zero);
  }
}

/// GPS simulé : position fixe (ou erreur), flux piloté par le test.
class PositionSimulee implements ServicePosition {
  PositionSimulee([this.position = const LatLng(33.9716, -6.8498)]);

  LatLng position;
  PositionIndisponible? erreur;
  int lectures = 0;
  int abonnes = 0;

  /// GPS lent : la réponse attend que le test termine ce Completer.
  Completer<void>? attente;
  final _flux = StreamController<LatLng>.broadcast();

  void bouger(LatLng p) => _flux.add(p);

  @override
  Future<LatLng> positionActuelle() async {
    lectures++;
    await attente?.future;
    if (erreur != null) throw erreur!;
    return position;
  }

  @override
  Stream<LatLng> suivre() {
    abonnes++;
    return _flux.stream;
  }
}

/// EF-62 : appuie sur [ouvrir] pendant une coupure réseau, attend « Réessayer », rétablit le
/// réseau, appuie, voit le chargement, puis [contenu].
Future<void> verifierReessayer(
  WidgetTester tester,
  ApiSimulee api, {
  required Finder ouvrir,
  required Finder contenu,
  double hauteurMin = 0,
}) async {
  final normal = api.serveur;
  final bouton = find.byKey(const Key('bouton-reessayer'));
  api.serveur = coupureReseau;
  await tester.tap(ouvrir);
  await tester.pumpAndSettle();
  expect(find.textContaining('Serveur injoignable'), findsOneWidget);
  expect(tester.getSize(bouton).height, greaterThanOrEqualTo(hauteurMin));

  final attente = Completer<void>();
  api.serveur = (r) async {
    await attente.future;
    return normal(r);
  };
  await tester.tap(bouton);
  await tester.pump();
  expect(find.byType(CircularProgressIndicator), findsOneWidget);
  expect(bouton, findsNothing);
  attente.complete();
  await tester.pumpAndSettle();
  expect(contenu, findsOneWidget);
  api.serveur = normal;
}
