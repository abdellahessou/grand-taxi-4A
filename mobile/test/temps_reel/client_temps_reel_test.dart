import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/auth/stockage_jetons.dart';
import 'package:grand_taxi/modeles/utilisateur.dart';
import 'package:grand_taxi/reseau/client_api.dart';
import 'package:grand_taxi/reseau/gestionnaire_jetons.dart';
import 'package:grand_taxi/temps_reel/client_temps_reel.dart';

import '../support/doublures.dart';

/// Reconnexion du temps réel : expiration du jeton (15 min), refus à la poignée de main,
/// coupure réseau, session perdue.
void main() {
  late ApiSimulee api;
  late StockageMemoire stockage;
  late FabriqueSimulee fabrique;
  late ClientTempsReel client;
  var generation = 1;

  setUp(() {
    generation = 1;
    stockage = StockageMemoire(
      const SessionStockee(
        jetons: Jetons(acces: 'acces-1', refresh: 'refresh-1'),
        utilisateur: Utilisateur(id: 'u-1', telephone: '+212610000002', role: 'CHAUFFEUR'),
      ),
    );
    api = ApiSimulee((r) {
      generation++;
      return ReponseSimulee(200, {
        'acces': 'acces-$generation',
        'refresh': 'refresh-$generation',
        'accesExpireDansS': 900,
      });
    });
    final jetons = GestionnaireJetons(
      stockage: stockage,
      dioSansJeton: Dio(optionsDeBase('http://api.test'))..httpClientAdapter = api,
    );
    fabrique = FabriqueSimulee();
    client = ClientTempsReel(
      url: 'http://api.test',
      jetons: jetons,
      fabrique: fabrique.call,
      attenteApresPanne: const Duration(milliseconds: 1),
    );
  });

  tearDown(() => client.fermer());

  PriseSimulee prise() => fabrique.derniere!;

  test('se connecte avec le jeton d’accès courant', () async {
    client.demarrer();
    expect(client.etat.value, EtatTempsReel.connexion);
    await laisserPasser();
    expect(client.etat.value, EtatTempsReel.connecte);
    expect(prise().jetonsPresentes, ['acces-1']);
  });

  test('« jeton:expire » puis fermeture par le serveur : renouvelle et se reconnecte', () async {
    client.demarrer();
    await laisserPasser();
    prise().expirer();
    expect(client.etat.value, EtatTempsReel.reconnexion);
    await laisserPasser();
    expect(api.nombre('/auth/rafraichir'), 1);
    expect(prise().jetonsPresentes, ['acces-1', 'acces-2']);
    expect(client.etat.value, EtatTempsReel.connecte);
  });

  test(
    'jeton refusé à la poignée de main (app reprise après 15 min) : renouvelle puis reconnecte',
    () async {
      client.demarrer();
      prise().accepter = (jeton) => jeton != 'acces-1';
      await laisserPasser();
      expect(prise().jetonsPresentes, ['acces-1', 'acces-2']);
      expect(client.etat.value, EtatTempsReel.connecte);
    },
  );

  test('coupure réseau : attend la reconnexion de socket.io, sans renouveler le jeton', () async {
    client.demarrer();
    await laisserPasser();
    prise().emettre('disconnect', 'transport close');
    expect(client.etat.value, EtatTempsReel.reconnexion);
    await laisserPasser();
    expect(api.nombre('/auth/rafraichir'), 0);
    prise().emettre('connect');
    expect(client.etat.value, EtatTempsReel.connecte);
  });

  test('refresh refusé : hors ligne, sans boucle de reconnexion', () async {
    api.serveur = (_) => const ReponseSimulee(401, {'message': 'Refresh token invalide'});
    client.demarrer();
    await laisserPasser();
    prise().expirer();
    await laisserPasser();
    expect(client.etat.value, EtatTempsReel.horsLigne);
    expect(prise().jetonsPresentes, ['acces-1']);
    expect(stockage.session, isNull);
  });

  test('jeton toujours refusé malgré les renouvellements : abandon après 3 essais', () async {
    client.demarrer();
    prise().accepter = (_) => false;
    await laisserPasser(40);
    expect(client.etat.value, EtatTempsReel.horsLigne);
    expect(api.nombre('/auth/rafraichir'), 3);
  });

  test('panne réseau pendant le renouvellement : réessaie puis se reconnecte', () async {
    var essais = 0;
    api.serveur = (r) {
      if (++essais < 3) coupureReseau(r);
      return const ReponseSimulee(200, {
        'acces': 'acces-9',
        'refresh': 'refresh-9',
        'accesExpireDansS': 900,
      });
    };
    client.demarrer();
    await laisserPasser();
    prise().expirer();
    await Future<void>.delayed(const Duration(milliseconds: 50));
    await laisserPasser();
    expect(essais, 3);
    expect(prise().jetonsPresentes.last, 'acces-9');
    expect(client.etat.value, EtatTempsReel.connecte);
  });

  test('arrêt (déconnexion) : le socket est fermé et ne se reconnecte pas', () async {
    client.demarrer();
    await laisserPasser();
    final p = prise();
    client.arreter();
    expect(p.ferme, isTrue);
    p.emettre('disconnect', 'io server disconnect');
    await laisserPasser();
    expect(client.etat.value, EtatTempsReel.arrete);
    expect(api.nombre('/auth/rafraichir'), 0);
  });

  test('transmet les événements de l’API', () async {
    client.demarrer();
    await laisserPasser();
    final recus = <Object?>[];
    client.evenement('taxi:position').listen(recus.add);
    prise().pousser('taxi:position', {'serviceId': 's-1', 'lat': 34.0, 'lon': -6.8});
    prise().pousser('autre', 1);
    await laisserPasser();
    expect(recus, [
      {'serviceId': 's-1', 'lat': 34.0, 'lon': -6.8},
    ]);
  });
}
