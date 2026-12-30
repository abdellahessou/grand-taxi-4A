// Génère les 5 sons de l'app chauffeur (ENF-09 : un son distinct par événement) dans
// assets/sons/, en WAV PCM 16 bits mono à 22 050 Hz. Des sons de synthèse plutôt que des
// fichiers trouvés en ligne : aucune question de droits d'auteur.
//
//   dart run tool/generer_sons.dart
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

const frequence = 22050;

/// Une note : fréquence (Hz, 0 = silence) et durée (ms).
typedef Note = (double hz, int ms);

const sons = <String, List<Note>>{
  // Nouvelle demande : deux montées rapides, répétées (le plus insistant).
  'demande': [
    (880, 120),
    (1320, 160),
    (0, 80),
    (880, 120),
    (1320, 160),
    (0, 80),
    (880, 120),
    (1320, 240),
  ],
  // Demande annulée ou expirée : deux notes qui descendent.
  'annulee': [(660, 220), (440, 320)],
  // Client au point de prise en charge : trois bips courts et aigus.
  'client_au_point': [(1046, 90), (0, 70), (1046, 90), (0, 70), (1046, 90)],
  // Absent possible : une note grave et longue.
  'absent_possible': [(523, 600)],
  // Proposition acceptée : trois notes qui montent, la dernière longue.
  'proposition_acceptee': [(660, 120), (880, 120), (1175, 380)],
};

void main() {
  final dossier = Directory('assets/sons')..createSync(recursive: true);
  for (final e in sons.entries) {
    final f = File('${dossier.path}/${e.key}.wav')..writeAsBytesSync(_wav(e.value));
    stdout.writeln('${f.path} (${f.lengthSync()} octets)');
  }
}

Uint8List _wav(List<Note> notes) {
  final echantillons = <int>[];
  for (final (hz, ms) in notes) {
    final n = frequence * ms ~/ 1000;
    for (var i = 0; i < n; i++) {
      // Enveloppe de 8 ms au début et à la fin de chaque note : pas de clic.
      final bord = min(i, n - 1 - i) / (frequence * 0.008);
      final env = min(1.0, bord);
      final v = hz == 0 ? 0.0 : sin(2 * pi * hz * i / frequence) * env * 0.6;
      echantillons.add((v * 32767).round());
    }
  }
  final donnees = ByteData(echantillons.length * 2);
  for (var i = 0; i < echantillons.length; i++) {
    donnees.setInt16(i * 2, echantillons[i], Endian.little);
  }
  final entete = ByteData(44)
    ..setUint32(0, 0x52494646) // RIFF
    ..setUint32(4, 36 + donnees.lengthInBytes, Endian.little)
    ..setUint32(8, 0x57415645) // WAVE
    ..setUint32(12, 0x666d7420) // fmt
    ..setUint32(16, 16, Endian.little)
    ..setUint16(20, 1, Endian.little) // PCM
    ..setUint16(22, 1, Endian.little) // mono
    ..setUint32(24, frequence, Endian.little)
    ..setUint32(28, frequence * 2, Endian.little)
    ..setUint16(32, 2, Endian.little)
    ..setUint16(34, 16, Endian.little)
    ..setUint32(36, 0x64617461) // data
    ..setUint32(40, donnees.lengthInBytes, Endian.little);
  return Uint8List.fromList([...entete.buffer.asUint8List(), ...donnees.buffer.asUint8List()]);
}
