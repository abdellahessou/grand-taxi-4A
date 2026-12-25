import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../auth/session.dart';
import '../reseau/erreurs.dart';
import 'chauffeur_depot.dart';

/// D5 a (5C) : file des DÉPOSÉ confirmés sans réseau (maquette 5).
///
/// - Chaque DÉPOSÉ passe par la file : il est écrit dans shared_preferences, puis envoyé. S'il
///   part, il est retiré ; sans réseau, il reste et sera rejoué à la reconnexion, ou au
///   prochain lancement si l'app a été tuée entre-temps.
/// - Rejouer est sans risque : l'API renvoie l'état courant quand la même action est rejouée
///   (D5c), et une dépose déjà détectée par le système (TERMINEE) donne aussi 200.
/// - Seul un refus définitif retire l'entrée sans dépose : [refusDefinitifs]. Le serveur fait
///   foi, et rejouer à l'infini une action refusée bloquerait la file. Tout le reste la garde :
///   panne réseau, 5xx, jeton non renouvelé (401), 403, 408, 425 et 429 (défaut n° 14).
/// - La file est rangée par chauffeur : si sa session se termine, elle l'attend jusqu'à sa
///   prochaine connexion, et un autre compte sur le même téléphone ne la rejoue pas.
/// - Seul DÉPOSÉ est mis en file : un ±1 sur les places (MONTÉ / DESCENDU) rejoué deux fois
///   fausserait les compteurs, ces boutons sont donc grisés hors ligne.
class FileActions {
  FileActions(this._depot, this._stockage);

  final ChauffeurDepot _depot;
  final StockageFile _stockage;
  Future<void>? _enCours;
  Future<void> _ecritures = Future.value();

  /// Rejouer la même dépose donnerait toujours la même réponse : demande mal formée (400),
  /// réservation inconnue ou d'un autre taxi (404), état qui ne permet plus la dépose (409).
  static const refusDefinitifs = {400, 404, 409};

  Future<List<String>> enAttente() async {
    final brut = await _stockage.lire();
    if (brut == null) return [];
    return (jsonDecode(brut) as List).cast<String>();
  }

  Future<void> _ecrire(List<String> ids) => _stockage.ecrire(ids.isEmpty ? null : jsonEncode(ids));

  /// Lit et réécrit la file d'un seul tenant : une dépose ajoutée pendant qu'une autre est
  /// retirée n'est pas écrasée.
  Future<void> _modifier(List<String> Function(List<String> ids) changer) {
    final tour = _ecritures.then((_) async => _ecrire(changer(await enAttente())));
    _ecritures = tour.catchError((Object _) {});
    return tour;
  }

  /// Ajoute la dépose puis tente l'envoi. Vrai si elle est partie, faux si elle attend le réseau.
  Future<bool> deposer(String reservationId) async {
    await _modifier((ids) => ids.contains(reservationId) ? ids : [...ids, reservationId]);
    // Un envoi déjà lancé a pu lire la file avant cet ajout : on attend sa fin, puis on relance.
    await _enCours;
    await rejouer();
    return !(await enAttente()).contains(reservationId);
  }

  /// Envoie les déposes en attente, dans l'ordre. S'arrête à la première qui doit être gardée.
  /// Deux appels simultanés (reconnexion et appui) partagent le même envoi.
  Future<void> rejouer() => _enCours ??= _rejouer().whenComplete(() => _enCours = null);

  Future<void> _rejouer() async {
    for (var ids = await enAttente(); ids.isNotEmpty; ids = await enAttente()) {
      final id = ids.first;
      try {
        await _depot.action(id, ActionChauffeur.deposer);
      } on ErreurApi catch (e) {
        if (!refusDefinitifs.contains(e.statut)) return;
      }
      await _modifier((ids) => [...ids]..remove(id));
    }
  }
}

/// Où la file est gardée : une interface, pour que les tests la tiennent en mémoire.
abstract interface class StockageFile {
  Future<String?> lire();

  /// null efface la file.
  Future<void> ecrire(String? valeur);
}

class StockagePreferences implements StockageFile {
  StockagePreferences(String chauffeurId) : cle = 'chauffeur.deposes_en_attente.$chauffeurId';

  final String cle;
  late final _p = SharedPreferencesAsync();

  @override
  Future<String?> lire() => _p.getString(cle);

  @override
  Future<void> ecrire(String? valeur) =>
      valeur == null ? _p.remove(cle) : _p.setString(cle, valeur);
}

final stockageFileProvider = Provider<StockageFile>((ref) {
  final id = ref.watch(
    sessionProvider.select((s) => s is SessionConnectee ? s.utilisateur.id : 'aucun'),
  );
  return StockagePreferences(id);
});

final fileActionsProvider = Provider<FileActions>(
  (ref) => FileActions(ref.watch(chauffeurDepotProvider), ref.watch(stockageFileProvider)),
);
