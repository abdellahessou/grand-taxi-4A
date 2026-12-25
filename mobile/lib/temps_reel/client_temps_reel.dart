import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import '../reseau/erreurs.dart';
import '../reseau/gestionnaire_jetons.dart';

enum EtatTempsReel {
  /// Pas encore démarré, ou arrêté (déconnexion de l'utilisateur).
  arrete,

  /// Première connexion en cours.
  connexion,
  connecte,

  /// Coupure réseau, expiration du jeton : socket.io ou nous-mêmes retentons.
  reconnexion,

  /// Abandon : session perdue ou jeton refusé plusieurs fois de suite.
  horsLigne,
}

/// Un événement poussé par le serveur (« taxi:position », « reservation:… »).
class EvenementTempsReel {
  const EvenementTempsReel(this.nom, this.donnees);

  final String nom;
  final Object? donnees;
}

/// Ce que [ClientTempsReel] utilise d'un socket socket.io : une interface pour que les
/// tests simulent le serveur (refus du jeton, expiration, coupure) sans réseau.
abstract interface class PriseSocket {
  void connecter();
  void fermer();
  void sur(String evenement, void Function(Object? donnees) traitement);
  void surTout(void Function(String evenement, Object? donnees) traitement);

  /// Émet un événement et attend l'accusé du serveur (callback socket.io). Sans accusé avant
  /// [delai], la future échoue avec un TimeoutException (5C : positions du chauffeur).
  Future<Object?> emettreAvecAccuse(String evenement, Object? donnees, Duration delai);
}

/// [authentifier] est appelé à chaque tentative de connexion pour obtenir le jeton courant.
typedef FabriquePriseSocket = PriseSocket Function(
  String url,
  Future<Map<String, String>> Function() authentifier,
);

/// Raisons de déconnexion de socket.io (identiques côté serveur Node).
const _fermeeParServeur = 'io server disconnect';
const _fermeeParClient = 'io client disconnect';

/// Client du WebSocket de l'API (socket.io 4.8, D1d) : reçoit les positions et les
/// transitions ; les actions restent en REST.
///
/// Reconnexion :
/// - coupure réseau : socket.io retente seul (1 s, puis jusqu'à 3 s entre deux essais) et
///   abandonne un essai sans réponse après 5 s ;
/// - « jeton:expire » puis fermeture par le serveur (le jeton d'accès a 15 min de vie),
///   ou refus du jeton à la poignée de main : on renouvelle le jeton (POST /auth/rafraichir)
///   et on se reconnecte nous-mêmes, car socket.io ne le fait pas après une fermeture
///   décidée par le serveur.
class ClientTempsReel {
  ClientTempsReel({
    required this.url,
    required this.jetons,
    FabriquePriseSocket? fabrique,
    this.maxRefusJeton = 3,
    this.attenteApresPanne = const Duration(seconds: 2),
  }) : _fabrique = fabrique ?? priseSocketIo {
    // Journal de mise au point (flutter run) : horodatage de chaque changement d'état, pour
    // mesurer la durée d'une reconnexion (ENF-06) sans outil de plus.
    etat.addListener(
      () => debugPrint('[temps réel] ${DateTime.now().toIso8601String()} ${etat.value.name}'),
    );
  }

  final String url;
  final GestionnaireJetons jetons;
  final FabriquePriseSocket _fabrique;

  /// Refus du jeton d'affilée (même après renouvellement) avant d'abandonner.
  final int maxRefusJeton;

  /// Attente avant de réessayer un renouvellement qui a échoué sur une panne (réseau, 429).
  final Duration attenteApresPanne;

  final etat = ValueNotifier(EtatTempsReel.arrete);
  final _evenements = StreamController<EvenementTempsReel>.broadcast();

  PriseSocket? _prise;
  String? _jetonPresente;
  int _refus = 0;
  bool _renouvellement = false;
  bool _arrete = true;

  Stream<EvenementTempsReel> get evenements => _evenements.stream;

  Stream<Object?> evenement(String nom) =>
      evenements.where((e) => e.nom == nom).map((e) => e.donnees);

  void demarrer() {
    if (!_arrete) return;
    _arrete = false;
    _refus = 0;
    etat.value = EtatTempsReel.connexion;
    final prise = _fabrique(url, () async {
      _jetonPresente = await jetons.jetonAcces();
      return {'token': _jetonPresente ?? ''};
    });
    prise
      ..sur('connect', (_) {
        _refus = 0;
        etat.value = EtatTempsReel.connecte;
      })
      ..sur('disconnect', (raison) {
        if (_arrete || raison == _fermeeParClient) return;
        if (raison == _fermeeParServeur) {
          unawaited(_renouvelerPuisReconnecter());
        } else {
          etat.value = EtatTempsReel.reconnexion;
        }
      })
      ..sur('connect_error', (erreur) {
        if (_arrete) return;
        if (_estRefusDuJeton(erreur)) {
          unawaited(_renouvelerPuisReconnecter());
        } else {
          etat.value = EtatTempsReel.reconnexion;
        }
      })
      ..surTout((nom, donnees) {
        if (!_evenements.isClosed) _evenements.add(EvenementTempsReel(nom, donnees));
      });
    _prise = prise;
    prise.connecter();
  }

  /// Le serveur refuse avec « Jeton manquant » ou « Jeton invalide ou expiré » (D3d).
  static bool _estRefusDuJeton(Object? erreur) {
    final message = erreur is Map ? erreur['message'] : erreur;
    return message is String && message.contains('Jeton');
  }

  Future<void> _renouvelerPuisReconnecter() async {
    if (_renouvellement || _arrete) return;
    _renouvellement = true;
    etat.value = EtatTempsReel.reconnexion;
    try {
      if (++_refus > maxRefusJeton) {
        etat.value = EtatTempsReel.horsLigne;
        return;
      }
      var essai = 0;
      while (!_arrete) {
        try {
          await jetons.rafraichir(jetonEchoue: _jetonPresente);
          break;
        } on SessionPerdue {
          // La session repasse à « déconnecté » et arrête ce client.
          etat.value = EtatTempsReel.horsLigne;
          return;
        } on ErreurApi {
          // Panne passagère : on garde les jetons et on réessaie (2 s, 4 s… 30 s au plus).
          final attente = attenteApresPanne * pow(2, min(essai++, 4)).toInt();
          await Future<void>.delayed(
            attente > const Duration(seconds: 30) ? const Duration(seconds: 30) : attente,
          );
        }
      }
      if (!_arrete) _prise?.connecter();
    } finally {
      _renouvellement = false;
    }
  }

  /// 5C : position du chauffeur, avec l'accusé du serveur ({ok, abscisse, aLaStation…}).
  /// Null si le socket n'est pas connecté ou si l'accusé n'arrive pas à temps : la position
  /// suivante remplacera celle-ci (pas de file d'attente pour les positions).
  Future<Object?> emettre(
    String evenement,
    Object? donnees, {
    Duration delai = const Duration(seconds: 5),
  }) async {
    final prise = _prise;
    if (prise == null || etat.value != EtatTempsReel.connecte) return null;
    try {
      return await prise.emettreAvecAccuse(evenement, donnees, delai);
    } on TimeoutException {
      return null;
    }
  }

  /// Ferme le socket, sans reconnexion (l'utilisateur quitte le temps réel).
  void arreter() {
    _couper();
    etat.value = EtatTempsReel.arrete;
  }

  void _couper() {
    _arrete = true;
    _prise?.fermer();
    _prise = null;
  }

  /// Fin de vie (déconnexion de l'utilisateur) : appelé par Riverpod pendant la libération
  /// du provider. On ne notifie plus l'état à ce moment : un provider en cours de libération
  /// ne doit pas recevoir de nouvelle valeur.
  Future<void> fermer() async {
    _couper();
    etat.dispose();
    await _evenements.close();
  }
}

/// Implémentation réelle avec socket_io_client 3.1.6.
PriseSocket priseSocketIo(String url, Future<Map<String, String>> Function() authentifier) {
  final socket = io.io(
    url,
    io.OptionBuilder()
        // WebSocket seul : pas de long polling, inutile sur mobile et plus lent à monter.
        .setTransports(['websocket'])
        .disableAutoConnect()
        // Une connexion neuve par session : io() garde sinon un gestionnaire partagé par URL.
        .enableForceNew()
        .enableReconnection()
        .setReconnectionDelay(1000)
        // ENF-06 : un essai lancé pendant la coupure peut rester sans réponse. Avec le délai
        // par défaut (20 s), l'app mettait jusqu'à 24 s à revenir. Ici, au pire 5 s + 3 s.
        .setReconnectionDelayMax(3000)
        .setTimeout(5000)
        .setAuthFn((rappel) => authentifier().then(rappel))
        .build(),
  );
  return _PriseSocketIo(socket);
}

class _PriseSocketIo implements PriseSocket {
  _PriseSocketIo(this._s);

  final io.Socket _s;

  @override
  void connecter() => _s.connect();

  @override
  void fermer() => _s.dispose();

  @override
  void sur(String evenement, void Function(Object? donnees) traitement) =>
      _s.on(evenement, (Object? d) => traitement(d));

  @override
  void surTout(void Function(String evenement, Object? donnees) traitement) =>
      _s.onAny((String e, Object? d) => traitement(e, d));

  @override
  Future<Object?> emettreAvecAccuse(String evenement, Object? donnees, Duration delai) {
    final accuse = Completer<Object?>();
    _s.emitWithAck(
      evenement,
      donnees,
      ack: (Object? reponse) {
        if (!accuse.isCompleted) accuse.complete(reponse);
      },
    );
    return accuse.future.timeout(delai);
  }
}
