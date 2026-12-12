import 'dart:async';

import 'package:dio/dio.dart';

import '../auth/stockage_jetons.dart';
import '../modeles/json.dart';
import '../modeles/utilisateur.dart';
import 'erreurs.dart';

/// Le refresh token est refusé (expiré, révoqué, compte suspendu) : il faut se reconnecter.
class SessionPerdue implements Exception {
  const SessionPerdue(this.raison);

  final String raison;

  @override
  String toString() => 'Session perdue : $raison';
}

/// Garde la paire de jetons et la renouvelle, pour le client HTTP et pour socket.io.
///
/// Un seul rafraîchissement à la fois (D3) : l'API applique une rotation, chaque refresh
/// token n'est utilisable qu'une fois (GETDEL dans Redis). Si deux requêtes reçoivent un 401
/// en même temps et rafraîchissent chacune de leur côté, la seconde présente un refresh déjà
/// consommé, se fait refuser, et l'utilisateur est déconnecté à tort. Ici, la seconde attend
/// le résultat de la première.
class GestionnaireJetons {
  GestionnaireJetons({required this.stockage, required Dio dioSansJeton}) : _dio = dioSansJeton;

  final StockageJetons stockage;

  /// Dio sans intercepteur de jeton : POST /auth/rafraichir ne doit pas se rappeler lui-même.
  final Dio _dio;

  Jetons? _jetons;
  bool _charge = false;
  Future<Jetons>? _enCours;
  final _sessionPerdue = StreamController<SessionPerdue>.broadcast();

  /// Émis quand le refresh est refusé : la session (auth/session.dart) repasse à « déconnecté ».
  Stream<SessionPerdue> get sessionPerdue => _sessionPerdue.stream;

  Future<Jetons?> courants() async {
    if (!_charge) {
      _jetons = (await stockage.lire())?.jetons;
      _charge = true;
    }
    return _jetons;
  }

  Future<String?> jetonAcces() async => (await courants())?.acces;

  /// Après une connexion réussie.
  Future<void> definir(SessionStockee session) async {
    await stockage.ecrire(session);
    _jetons = session.jetons;
    _charge = true;
  }

  /// Après une déconnexion volontaire.
  Future<void> oublier() async {
    await stockage.effacer();
    _jetons = null;
    _charge = true;
  }

  /// Renouvelle le jeton d'accès et renvoie le nouveau.
  ///
  /// [jetonEchoue] : le jeton refusé par le serveur. S'il n'est déjà plus le jeton courant,
  /// un autre appel l'a renouvelé entre-temps : on renvoie le courant sans rien demander.
  ///
  /// Lève [SessionPerdue] si l'API refuse le refresh (401, 403) ; les jetons sont alors
  /// effacés. Lève [ErreurApi] pour une panne passagère (réseau, 429, 5xx) : les jetons sont
  /// gardés, l'appelant pourra réessayer.
  Future<String> rafraichir({String? jetonEchoue}) async {
    final actuels = await courants();
    if (actuels == null) throw const SessionPerdue('aucune session');
    if (jetonEchoue != null && jetonEchoue != actuels.acces) return actuels.acces;
    final enCours = _enCours ??= _demander(actuels.refresh).whenComplete(() => _enCours = null);
    return (await enCours).acces;
  }

  Future<Jetons> _demander(String refresh) async {
    try {
      final r = await _dio.post<Object?>('/auth/rafraichir', data: {'refreshToken': refresh});
      final jetons = Jetons.fromJson(lireObjet(r.data));
      await stockage.remplacerJetons(jetons);
      _jetons = jetons;
      return jetons;
    } on DioException catch (e) {
      final statut = e.response?.statusCode;
      if (statut == 401 || statut == 403) {
        final perte = SessionPerdue(ErreurApi.depuis(e).message);
        await oublier();
        _sessionPerdue.add(perte);
        throw perte;
      }
      throw ErreurApi.depuis(e);
    }
  }

  Future<void> fermer() => _sessionPerdue.close();
}
