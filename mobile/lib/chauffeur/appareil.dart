import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Canal « grandtaxi/appareil » de MainActivity.kt (5C), sans paquet de plus :
/// permission de notification (Android 13+, D2 a) et écran allumé pendant le service (D4).
/// Hors Android (web, tests), les appels ne font rien.
abstract interface class Appareil {
  /// Vrai si la notification « En service » pourra s'afficher.
  Future<bool> demanderNotifications();

  Future<void> ecranAllume(bool allume);
}

class AppareilAndroid implements Appareil {
  const AppareilAndroid();

  static const _canal = MethodChannel('grandtaxi/appareil');

  bool get _android => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  @override
  Future<bool> demanderNotifications() async {
    if (!_android) return true;
    try {
      return await _canal.invokeMethod<bool>('demanderNotifications') ?? false;
    } on MissingPluginException {
      return true; // Flavor client ou tests : pas de canal.
    }
  }

  @override
  Future<void> ecranAllume(bool allume) async {
    if (!_android) return;
    try {
      await _canal.invokeMethod<void>('ecranAllume', allume);
    } on MissingPluginException {
      // Pas de canal : l'écran suit le réglage du téléphone.
    }
  }
}

final appareilProvider = Provider<Appareil>((ref) => const AppareilAndroid());
