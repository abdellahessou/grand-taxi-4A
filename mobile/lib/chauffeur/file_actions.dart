import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../reseau/erreurs.dart';
import 'chauffeur_depot.dart';

/// D5 a (5C) : file des DÉPOSÉ confirmés sans réseau (maquette 5).
///
/// - Chaque DÉPOSÉ passe par la file : il est écrit dans shared_preferences, puis envoyé. S'il
///   part, il est retiré ; sans réseau, il reste et sera rejoué à la reconnexion, ou au
///   prochain lancement si l'app a été tuée entre-temps.
/// - Rejouer est sans risque : l'API renvoie l'état courant quand la même action est rejouée
///   (D5c), et une dépose déjà détectée par le système (TERMINEE) donne aussi 200.
/// - Toute autre réponse du serveur (409, 404) retire l'entrée : le serveur fait foi, et
///   rejouer à l'infini une action refusée bloquerait la file.
/// - Seul DÉPOSÉ est mis en file : un ±1 sur les places (MONTÉ / DESCENDU) rejoué deux fois
///   fausserait les compteurs, ces boutons sont donc grisés hors ligne.
class FileActions {
  FileActions(this._depot, this._stockage);

  final ChauffeurDepot _depot;
  final StockageFile _stockage;
  Future<void>? _enCours;

  Future<List<String>> enAttente() async {
    final brut = await _stockage.lire();
    if (brut == null) return [];
    return (jsonDecode(brut) as List).cast<String>();
  }

  Future<void> _ecrire(List<String> ids) => _stockage.ecrire(ids.isEmpty ? null : jsonEncode(ids));

  /// Ajoute la dépose puis tente l'envoi. Vrai si elle est partie, faux si elle attend le réseau.
  Future<bool> deposer(String reservationId) async {
    final ids = await enAttente();
    if (!ids.contains(reservationId)) await _ecrire([...ids, reservationId]);
    await rejouer();
    return !(await enAttente()).contains(reservationId);
  }

  /// Envoie les déposes en attente, dans l'ordre. S'arrête à la première panne réseau.
  /// Deux appels simultanés (reconnexion et appui) partagent le même envoi.
  Future<void> rejouer() => _enCours ??= _rejouer().whenComplete(() => _enCours = null);

  Future<void> _rejouer() async {
    for (final id in await enAttente()) {
      try {
        await _depot.action(id, ActionChauffeur.deposer);
      } on ErreurApi catch (e) {
        if (e.reseau || e.statut == null || e.statut! >= 500) return;
      }
      await _ecrire((await enAttente())..remove(id));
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
  StockagePreferences([SharedPreferencesAsync? preferences])
    : _p = preferences ?? SharedPreferencesAsync();

  static const cle = 'chauffeur.deposes_en_attente';
  final SharedPreferencesAsync _p;

  @override
  Future<String?> lire() => _p.getString(cle);

  @override
  Future<void> ecrire(String? valeur) =>
      valeur == null ? _p.remove(cle) : _p.setString(cle, valeur);
}

final stockageFileProvider = Provider<StockageFile>((ref) => StockagePreferences());

final fileActionsProvider = Provider<FileActions>(
  (ref) => FileActions(ref.watch(chauffeurDepotProvider), ref.watch(stockageFileProvider)),
);
