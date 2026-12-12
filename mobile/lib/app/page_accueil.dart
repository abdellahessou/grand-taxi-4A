import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/session.dart';
import '../carte/carte_lignes.dart';
import '../config/saveur.dart';
import '../l10n/app_localizations.dart';
import '../temps_reel/voyant_temps_reel.dart';
import 'dependances.dart';

/// Écran d'accueil des fondations (5A) : la carte des lignes et l'état du temps réel.
/// Les parties 5B et 5C le remplacent par les écrans des maquettes.
class PageAccueil extends ConsumerWidget {
  const PageAccueil({super.key, this.tuiles = true});

  final bool tuiles;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final saveur = ref.watch(saveurProvider);
    final session = ref.watch(sessionProvider);
    final telephone = session is SessionConnectee ? session.utilisateur.telephone : '';
    return Scaffold(
      appBar: AppBar(
        title: Text(saveur == Saveur.chauffeur ? t.titreChauffeur : t.titreClient),
        actions: [
          IconButton(
            key: const Key('bouton-deconnexion'),
            tooltip: t.boutonDeconnexion,
            icon: const Icon(Icons.logout),
            onPressed: () => ref.read(sessionProvider.notifier).deconnecter(),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(
              children: [
                const VoyantTempsReel(),
                const Spacer(),
                Text(telephone, style: Theme.of(context).textTheme.bodySmall),
              ],
            ),
          ),
          Expanded(child: CarteLignes(tuiles: tuiles)),
        ],
      ),
    );
  }
}
