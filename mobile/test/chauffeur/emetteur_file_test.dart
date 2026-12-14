import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/chauffeur/chauffeur_depot.dart';
import 'package:grand_taxi/chauffeur/emetteur_position.dart';
import 'package:grand_taxi/chauffeur/file_actions.dart';
import 'package:grand_taxi/modeles/reservation.dart';
import 'package:grand_taxi/reseau/client_api.dart';
import 'package:latlong2/latlong.dart';

import '../support/app_client.dart' show reservationApi;
import '../support/doublures.dart';

class SourceSimulee implements SourcePositionChauffeur {
  final flux = StreamController<FixGps>.broadcast();

  @override
  Stream<FixGps> suivre() => flux.stream;
}

class StockageMemoireFile implements StockageFile {
  String? valeur;

  @override
  Future<String?> lire() async => valeur;

  @override
  Future<void> ecrire(String? v) async => valeur = v;
}

void main() {
  group('EmetteurPosition (ENF-04, cadences de /parametres/publics)', () {
    late SourceSimulee source;
    late DateTime heure;
    late List<Map<String, Object?>> envois;
    late EmetteurPosition emetteur;
    Object? reponse;

    setUp(() {
      source = SourceSimulee();
      heure = DateTime.utc(2026, 12, 14, 10);
      envois = [];
      reponse = {'ok': true, 'abscisse': 1200, 'aLaStation': false};
      emetteur = EmetteurPosition(
        source: source,
        envoyer: (p) async {
          envois.add(p);
          return reponse;
        },
        // Valeurs volontairement différentes des défauts : l'émetteur doit suivre l'API.
        parametres: const ParametresPublics(
          corridorM: 300,
          positionMouvementS: 4,
          positionArretS: 12,
          arretVitesseKmh: 6,
          terminusDistanceM: 300,
        ),
        maintenant: () => heure,
        tic: const Duration(days: 1),
      );
      addTearDown(emetteur.liberer);
    });

    Future<void> point(double vitesse) async {
      source.flux.add(FixGps(const LatLng(33.99, -6.85), vitesse));
      await laisserPasser();
    }

    Future<void> avancer(int s) async {
      heure = heure.add(Duration(seconds: s));
      await emetteur.verifier();
    }

    test('en mouvement : un envoi toutes les positionMouvementS secondes', () async {
      emetteur.demarrer();
      await point(30);
      expect(envois, hasLength(1));
      expect(envois.single['vitesse'], 30.0);
      expect(envois.single['horodatage'], heure.millisecondsSinceEpoch);
      expect(emetteur.dernierAccuse.value!.abscisseM, 1200);
      await avancer(3);
      expect(envois, hasLength(1));
      await avancer(1);
      expect(envois, hasLength(2));
    });

    test(
      'à l’arrêt (sous arretVitesseKmh) : positionArretS, même sans nouveau point GPS',
      () async {
        emetteur.demarrer();
        await point(5.9);
        expect(envois, hasLength(1));
        await avancer(11);
        expect(envois, hasLength(1));
        await avancer(1);
        // Le dernier point est renvoyé avec l'heure courante (ENF-05 : jamais « non à jour »).
        expect(envois, hasLength(2));
        expect(envois.last['horodatage'], heure.millisecondsSinceEpoch);
      },
    );

    test('hors ligne : rien en file, nouvel essai au tic suivant', () async {
      reponse = null;
      emetteur.demarrer();
      await point(30);
      expect(envois, hasLength(1));
      expect(emetteur.dernierAccuse.value, isNull);
      reponse = {'ok': true, 'abscisse': 1300, 'aLaStation': false};
      await avancer(1);
      expect(envois, hasLength(2));
      expect(emetteur.dernierAccuse.value!.abscisseM, 1300);
    });

    test('position ignorée par le serveur : l’ancienne abscisse est gardée', () async {
      emetteur.demarrer();
      await point(30);
      reponse = {'ok': true, 'ignoree': true, 'raison': 'trop rapprochée'};
      await avancer(4);
      expect(envois, hasLength(2));
      expect(emetteur.dernierAccuse.value!.abscisseM, 1200);
    });

    test('arrêter coupe le flux GPS', () async {
      emetteur.demarrer();
      expect(source.flux.hasListener, isTrue);
      emetteur.arreter();
      await laisserPasser();
      expect(source.flux.hasListener, isFalse);
    });
  });

  group('FileActions (D5 a : DÉPOSÉ hors ligne)', () {
    late StockageMemoireFile stockage;
    late FileActions file;
    late ReponseSimulee Function(RequestOptions) serveur;
    late ApiSimulee api;

    setUp(() {
      stockage = StockageMemoireFile();
      api = ApiSimulee((r) => serveur(r));
      final dio = Dio(optionsDeBase('http://api.test'))..httpClientAdapter = api;
      file = FileActions(ChauffeurDepot(dio), stockage);
    });

    test('en ligne : la dépose part tout de suite', () async {
      serveur = (_) => ReponseSimulee(200, reservationApi(etat: 'TERMINEE'));
      expect(await file.deposer('r-1'), isTrue);
      expect(await file.enAttente(), isEmpty);
      expect(api.nombre('/reservations/r-1/depose'), 1);
    });

    test('hors ligne : gardée, puis rejouée au retour du réseau', () async {
      serveur = coupureReseau;
      expect(await file.deposer('r-1'), isFalse);
      expect(await file.deposer('r-2'), isFalse);
      expect(await file.enAttente(), ['r-1', 'r-2']);
      // Survit à un redémarrage de l'app : une nouvelle file relit le stockage.
      serveur = (r) => ReponseSimulee(200, reservationApi(etat: 'TERMINEE'));
      final apresRedemarrage = FileActions(
        ChauffeurDepot(Dio(optionsDeBase('http://api.test'))..httpClientAdapter = api),
        stockage,
      );
      await apresRedemarrage.rejouer();
      expect(await apresRedemarrage.enAttente(), isEmpty);
      expect(stockage.valeur, isNull);
    });

    test('erreur 5xx : la dépose reste en file', () async {
      serveur = (_) => const ReponseSimulee(503, {'message': 'indisponible'});
      expect(await file.deposer('r-1'), isFalse);
      expect(await file.enAttente(), ['r-1']);
    });

    test('409 du serveur (déjà finie autrement) : retirée, le serveur fait foi', () async {
      serveur = (_) => const ReponseSimulee(409, {'message': 'Réservation ANNULEE'});
      await file.deposer('r-1');
      expect(await file.enAttente(), isEmpty);
    });

    test('deux rejeux simultanés n’envoient la dépose qu’une fois', () async {
      serveur = coupureReseau;
      await file.deposer('r-1');
      serveur = (_) => ReponseSimulee(200, reservationApi(etat: 'TERMINEE'));
      final avant = api.nombre('/reservations/r-1/depose');
      await Future.wait([file.rejouer(), file.rejouer()]);
      expect(api.nombre('/reservations/r-1/depose') - avant, 1);
    });
  });
}
