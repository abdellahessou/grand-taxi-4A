import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';

/// EF-60 / RM-21 (6-A) : page de confidentialité, lisible avant l'inscription et depuis le
/// profil. Sa version (VERSION_CONFIDENTIALITE côté API) est enregistrée avec le consentement.
/// Les durées de conservation sont l'hypothèse HR-15, à faire confirmer par l'encadrant.
class PageConfidentialite extends StatelessWidget {
  const PageConfidentialite({super.key});

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final titre = Theme.of(context).textTheme.titleMedium;
    Widget section(String entete, String texte) => Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(entete, style: titre),
          const SizedBox(height: 4),
          Text(texte),
        ],
      ),
    );
    return Scaffold(
      appBar: AppBar(title: Text(t.confidentialiteTitre)),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          section(t.confDonneesTitre, t.confDonneesTexte),
          section(t.confUsageTitre, t.confUsageTexte),
          section(t.confChauffeurTitre, t.confChauffeurTexte),
          // 6-E : carte en direct du back-office (EF-70, RM-25).
          section(t.confAdministrationTitre, t.confAdministrationTexte),
          section(t.confConservationTitre, t.confConservationTexte),
          section(t.confDroitsTitre, t.confDroitsTexte),
          Text(t.confVersion, style: Theme.of(context).textTheme.bodySmall),
        ],
      ),
    );
  }
}
