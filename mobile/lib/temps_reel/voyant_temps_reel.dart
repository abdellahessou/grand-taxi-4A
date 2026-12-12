import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import 'client_temps_reel.dart';
import 'temps_reel_providers.dart';

/// Pastille de couleur et libellé : vert connecté, orange en (re)connexion, rouge hors ligne.
class VoyantTempsReel extends ConsumerWidget {
  const VoyantTempsReel({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final (couleur, texte) = switch (ref.watch(etatTempsReelProvider)) {
      EtatTempsReel.connecte => (Couleurs.voyantOk, t.tempsReelConnecte),
      EtatTempsReel.connexion => (Couleurs.voyantAttente, t.tempsReelConnexion),
      EtatTempsReel.reconnexion => (Couleurs.voyantAttente, t.tempsReelReconnexion),
      EtatTempsReel.horsLigne ||
      EtatTempsReel.arrete => (Couleurs.voyantErreur, t.tempsReelHorsLigne),
    };
    return Semantics(
      label: texte,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            key: const Key('voyant-pastille'),
            width: 12,
            height: 12,
            decoration: BoxDecoration(color: couleur, shape: BoxShape.circle),
          ),
          const SizedBox(width: 8),
          Text(texte),
        ],
      ),
    );
  }
}
