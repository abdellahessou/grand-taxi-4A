import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../app/dependances.dart';
import '../auth/session.dart';
import 'client_temps_reel.dart';

/// Fabrique du socket : remplacée dans les tests de widgets (pas de réseau).
final fabriquePriseSocketProvider = Provider<FabriquePriseSocket>((ref) => priseSocketIo);

/// Le client temps réel vit tant que l'utilisateur est connecté : il démarre à la
/// connexion et s'arrête à la déconnexion (ou à la perte de session).
final tempsReelProvider = Provider<ClientTempsReel?>((ref) {
  final connecte = ref.watch(sessionProvider.select((s) => s is SessionConnectee));
  if (!connecte) return null;
  final client = ClientTempsReel(
    url: ref.watch(configurationProvider).apiUrl,
    jetons: ref.watch(gestionnaireJetonsProvider),
    fabrique: ref.watch(fabriquePriseSocketProvider),
  );
  ref.onDispose(client.fermer);
  client.demarrer();
  return client;
});

/// État affiché par le voyant (VoyantTempsReel).
final etatTempsReelProvider = NotifierProvider<EtatTempsReelNotifier, EtatTempsReel>(
  EtatTempsReelNotifier.new,
);

class EtatTempsReelNotifier extends Notifier<EtatTempsReel> {
  @override
  EtatTempsReel build() {
    final client = ref.watch(tempsReelProvider);
    if (client == null) return EtatTempsReel.arrete;
    void suivre() => state = client.etat.value;
    client.etat.addListener(suivre);
    ref.onDispose(() => client.etat.removeListener(suivre));
    return client.etat.value;
  }
}
