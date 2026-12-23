import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/chauffeur/appareil.dart';
import 'package:grand_taxi/notifications/enregistrement_push.dart';
import 'package:grand_taxi/notifications/service_push.dart';
import 'package:grand_taxi/app/app.dart';
import 'package:grand_taxi/app/dependances.dart';
import 'package:grand_taxi/auth/stockage_jetons.dart';
import 'package:grand_taxi/config/saveur.dart';
import 'package:grand_taxi/modeles/utilisateur.dart';
import 'package:grand_taxi/position/service_position.dart';
import 'package:grand_taxi/reseau/client_api.dart';
import 'package:grand_taxi/reseau/gestionnaire_jetons.dart';
import 'package:grand_taxi/temps_reel/temps_reel_providers.dart';

import 'doublures.dart';

/// Ligne de test : Agdal (nord) → Hay Riad (sud), trois points, deux arrêts.
const ligneApi = {
  'id': 'l-1',
  'nom': 'Agdal → Hay Riad',
  'sens': 'ALLER',
  'ville': 'Rabat',
  'longueurM': 5000,
  'tarifDh': 7,
  'tarifNuitDh': 8.5,
  'active': true,
  'trace': {
    'type': 'LineString',
    'coordinates': [
      [-6.8500, 34.0000],
      [-6.8500, 33.9800],
      [-6.8500, 33.9550],
    ],
  },
  'arrets': [
    {
      'id': 'a-1',
      'nom': 'Station Agdal',
      'ordre': 1,
      'abscisseM': 0,
      'position': {
        'type': 'Point',
        'coordinates': [-6.8500, 34.0000],
      },
    },
    {
      'id': 'a-2',
      'nom': 'Hay Riad',
      'ordre': 2,
      'abscisseM': 5000,
      'position': {
        'type': 'Point',
        'coordinates': [-6.8500, 33.9550],
      },
    },
  ],
};

Map<String, Object?> candidatApi({
  String serviceId = 's-1',
  String numero = '142',
  int places = 3,
  int etaS = 240,
  bool nonAJour = false,
  int ageS = 2,
  bool? trajetCroise,
  int? marcheArriveeM,
}) => {
  'serviceId': serviceId,
  'ligneId': 'l-1',
  'ligneNom': 'Agdal → Hay Riad',
  'numeroTaxi': numero,
  'placesLibres': places,
  'noteChauffeur': 4.6,
  'etaS': etaS,
  'etaSource': 'OSRM',
  'nonAJour': nonAJour,
  'ageS': ageS,
  'position': {'lat': 33.999, 'lon': -6.85},
  'trajetCroise': ?trajetCroise,
  'marcheDepartM': 40,
  'marcheArriveeM': ?marcheArriveeM,
};

Map<String, Object?> rechercheApi(List<Map<String, Object?>> candidats) => {
  'lignes': [
    {'id': 'l-1', 'nom': 'Agdal → Hay Riad', 'abscisseClientM': 1000, 'abscisseDestinationM': 5000},
  ],
  'candidats': candidats,
};

Map<String, Object?> reservationApi({
  String id = 'r-1',
  String etat = 'DEMANDEE',
  int nbPlaces = 2,
  String? motif,
  int? noteDonnee,
  String demandeeLe = '2026-12-13T10:00:00.000Z',
  String expireLe = '2026-12-13T10:00:30.000Z',
  List<Map<String, Object?>>? transitions,
  Map<String, Object?>? destinationClient,
  int? marcheArriveeM,
  num? montantDuDh,
}) => {
  'id': id,
  'serviceId': 's-1',
  'clientId': 'u-1',
  'nbPlaces': nbPlaces,
  'etat': etat,
  'motifAnnulation': motif,
  'priseEnCharge': {'lon': -6.85, 'lat': 33.991},
  'depose': {'lon': -6.85, 'lat': 33.955},
  'abscissePecM': 1000,
  'abscisseDeposeM': 5000,
  'trajetCroise': (marcheArriveeM ?? 0) > 300,
  'destinationClient': destinationClient,
  'marcheArriveeM': marcheArriveeM,
  'demandeeLe': demandeeLe,
  'expireLe': expireLe,
  'termineeLe': etat == 'TERMINEE' ? '2026-12-13T10:20:00.000Z' : null,
  'numeroTaxi': '142',
  // EF-65 (6-D) : envoyée au client de l'acceptation à la dépose seulement.
  'immatriculation': const {'ACCEPTEE', 'EN_APPROCHE', 'A_BORD'}.contains(etat)
      ? '12345-A-1'
      : null,
  'ligneNom': 'Agdal → Hay Riad',
  'noteChauffeur': 4.6,
  'noteDonnee': noteDonnee,
  // RM-23 : dû en entier dès À bord, 0 si le client n'est pas monté.
  'montantDuDh': montantDuDh ?? (const {'A_BORD', 'TERMINEE'}.contains(etat) ? 14 : 0),
  'transitions': ?transitions,
};

/// App client démarrée avec une session CLIENT enregistrée, sans réseau.
class AppareilAccorde implements Appareil {
  const AppareilAccorde();

  @override
  Future<bool> demanderNotifications() async => true;

  @override
  Future<void> ecranAllume(bool allume) async {}
}

class AppClientSimulee {
  AppClientSimulee(Serveur serveur) : api = ApiSimulee(serveur);

  final ApiSimulee api;
  final stockage = StockageMemoire();
  final fabrique = FabriqueSimulee();
  final position = PositionSimulee();

  /// 5E : FCM simulé ; sans réglage, pas de notifications (comme sur le web).
  ServicePush push = const AucunPush();
  late final ProviderContainer container;

  /// Reprise automatique de Riverpod, coupée en test. null : celle de la vraie app.
  Duration? Function(int essai, Object erreur)? reprise = (_, _) => null;

  PriseSimulee get prise => fabrique.derniere!;

  Future<void> demarrer(WidgetTester tester) async {
    stockage.session = const SessionStockee(
      jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
      utilisateur: Utilisateur(id: 'u-1', telephone: '+212610000001', role: 'CLIENT'),
    );
    final jetons = GestionnaireJetons(
      stockage: stockage,
      dioSansJeton: Dio(optionsDeBase('http://api.test'))..httpClientAdapter = api,
    );
    container = ProviderContainer(
      overrides: [
        saveurProvider.overrideWithValue(Saveur.client),
        stockageJetonsProvider.overrideWithValue(stockage),
        gestionnaireJetonsProvider.overrideWithValue(jetons),
        dioProvider.overrideWithValue(creerDio('http://api.test', jetons)..httpClientAdapter = api),
        fabriquePriseSocketProvider.overrideWithValue(fabrique.call),
        tuilesActiveesProvider.overrideWithValue(false),
        servicePositionProvider.overrideWithValue(position),
        servicePushProvider.overrideWithValue(push),
        // Pas de canal Android en test : la permission de notification est accordée.
        appareilProvider.overrideWithValue(const AppareilAccorde()),
      ],
      retry: reprise,
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const GrandTaxiApp()),
    );
    await tester.pumpAndSettle();
  }
}
