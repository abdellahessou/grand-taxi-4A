import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../app/dependances.dart';
import '../config/saveur.dart';
import '../l10n/app_localizations.dart';

/// EF-60 / RM-21 (6-A) : page de confidentialité. Client : lisible avant l'inscription et depuis
/// le profil. Sa version (VERSION_CONFIDENTIALITE côté API) est enregistrée avec le consentement.
/// Chauffeur (6-E) : lisible avant la connexion et depuis le profil, avec un texte à lui, car
/// c'est sa position qui est suivie pendant le service.
/// Le texte dit ce que le code fait : aucune suppression automatique n'existe. Les durées de HR-15
/// sont un objectif pour une mise en production, elles ne sont donc pas annoncées ici.
class PageConfidentialite extends ConsumerWidget {
  const PageConfidentialite({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final chauffeur = ref.watch(saveurProvider) == Saveur.chauffeur;
    final sections = chauffeur
        ? [
            (t.confDonneesTitre, t.confChDonneesTexte),
            (t.confChEnvoiTitre, t.confChEnvoiTexte),
            (t.confChVisibleTitre, t.confChVisibleTexte),
            (t.confConservationTitre, t.confChConservationTexte),
            (t.confDroitsTitre, t.confChDroitsTexte),
          ]
        : [
            (t.confDonneesTitre, t.confDonneesTexte),
            (t.confUsageTitre, t.confUsageTexte),
            (t.confChauffeurTitre, t.confChauffeurTexte),
            // 6-E : carte en direct du back-office (EF-70, RM-25).
            (t.confAdministrationTitre, t.confAdministrationTexte),
            (t.confConservationTitre, t.confConservationTexte),
            (t.confDroitsTitre, t.confDroitsTexte),
          ];
    return Scaffold(
      appBar: AppBar(title: Text(t.confidentialiteTitre)),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          for (final (entete, texte) in sections)
            Padding(
              padding: const EdgeInsets.only(bottom: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(entete, style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 4),
                  Text(texte),
                ],
              ),
            ),
          Text(t.confVersion, style: Theme.of(context).textTheme.bodySmall),
        ],
      ),
    );
  }
}
