import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../modeles/json.dart';
import '../modeles/utilisateur.dart';

/// Ce qui survit à un redémarrage de l'app : la paire de jetons et l'utilisateur connecté.
class SessionStockee {
  const SessionStockee({required this.jetons, required this.utilisateur});

  final Jetons jetons;
  final Utilisateur utilisateur;
}

/// Stockage de la session. Interface pour que les tests utilisent [StockageMemoire].
abstract interface class StockageJetons {
  Future<SessionStockee?> lire();
  Future<void> ecrire(SessionStockee session);

  /// Après une rotation : seul le couple de jetons change.
  Future<void> remplacerJetons(Jetons jetons);
  Future<void> effacer();
}

/// Android : Keystore (chiffrement matériel). Chrome : flutter_secure_storage chiffre avec
/// WebCrypto, mais la clé reste dans le navigateur, donc tout script de la page peut la lire.
/// Acceptable pour le développement seulement (voir mobile/README.md).
class StockageSecurise implements StockageJetons {
  StockageSecurise([FlutterSecureStorage? stockage])
    : _s = stockage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _s;

  static const _acces = 'jeton_acces';
  static const _refresh = 'jeton_refresh';
  static const _utilisateur = 'utilisateur';

  @override
  Future<SessionStockee?> lire() async {
    final acces = await _s.read(key: _acces);
    final refresh = await _s.read(key: _refresh);
    final utilisateur = await _s.read(key: _utilisateur);
    if (acces == null || refresh == null || utilisateur == null) return null;
    try {
      return SessionStockee(
        jetons: Jetons(acces: acces, refresh: refresh),
        utilisateur: Utilisateur.fromJson(lireObjet(jsonDecode(utilisateur))),
      );
    } on FormatException {
      // Données d'une ancienne version de l'app : on repart d'une session vide.
      await effacer();
      return null;
    }
  }

  @override
  Future<void> ecrire(SessionStockee session) async {
    await remplacerJetons(session.jetons);
    await _s.write(key: _utilisateur, value: jsonEncode(session.utilisateur.toJson()));
  }

  @override
  Future<void> remplacerJetons(Jetons jetons) async {
    await _s.write(key: _acces, value: jetons.acces);
    await _s.write(key: _refresh, value: jetons.refresh);
  }

  @override
  Future<void> effacer() async {
    await _s.delete(key: _acces);
    await _s.delete(key: _refresh);
    await _s.delete(key: _utilisateur);
  }
}

/// Stockage en mémoire, pour les tests.
class StockageMemoire implements StockageJetons {
  StockageMemoire([this.session]);

  SessionStockee? session;

  @override
  Future<SessionStockee?> lire() async => session;

  @override
  Future<void> ecrire(SessionStockee session) async => this.session = session;

  @override
  Future<void> remplacerJetons(Jetons jetons) async {
    final s = session;
    if (s != null) session = SessionStockee(jetons: jetons, utilisateur: s.utilisateur);
  }

  @override
  Future<void> effacer() async => session = null;
}
