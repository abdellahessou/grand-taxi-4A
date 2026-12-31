import 'package:audioplayers/audioplayers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// ENF-09 : un son distinct par événement (D3 a). Les fichiers sont générés par
/// tool/generer_sons.dart.
enum Alerte {
  demande('sons/demande.wav'),
  annulee('sons/annulee.wav'),
  clientAuPoint('sons/client_au_point.wav'),
  absentPossible('sons/absent_possible.wav'),

  /// EF-89 : le client a dit Oui.
  propositionAcceptee('sons/proposition_acceptee.wav');

  const Alerte(this.fichier);

  final String fichier;
}

abstract interface class AlertesSonores {
  Future<void> jouer(Alerte alerte);
}

/// audioplayers 6.8.1. Un lecteur par alerte : une annulation ne coupe pas le son d'une
/// nouvelle demande. Une erreur de lecture (pas de sortie audio) ne doit jamais bloquer
/// l'écran : le texte et le bandeau suffisent alors.
class AlertesAudioplayers implements AlertesSonores {
  final _lecteurs = <Alerte, AudioPlayer>{};

  @override
  Future<void> jouer(Alerte alerte) async {
    try {
      final l = _lecteurs[alerte] ??= AudioPlayer();
      await l.stop();
      await l.play(AssetSource(alerte.fichier));
    } on Object {
      // Son indisponible : rien de plus à faire.
    }
  }

  Future<void> liberer() async {
    for (final l in _lecteurs.values) {
      await l.dispose();
    }
  }
}

final alertesSonoresProvider = Provider<AlertesSonores>((ref) {
  final a = AlertesAudioplayers();
  ref.onDispose(a.liberer);
  return a;
});
