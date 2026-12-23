import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../comptes/comptes_depot.dart';
import '../comptes/format.dart';
import '../l10n/app_localizations.dart';
import '../modeles/profil.dart';
import '../reseau/erreurs.dart';
import 'widgets_chauffeur.dart';

/// EF-56 (6-A) : profil du chauffeur, en lecture seule (RM-19 : l'identité, le véhicule et
/// les pièces ont été saisis par l'ADMIN ; une correction passe par le support). Seul le mot
/// de passe se change ici. D8 a : accessible seulement hors service (le routeur l'impose).
class PageProfilChauffeur extends ConsumerWidget {
  const PageProfilChauffeur({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final p = ref.watch(profilProvider);
    return Scaffold(
      appBar: AppBar(title: Text(t.profilTitre)),
      body: SafeArea(
        child: switch (p) {
          AsyncData(:final value) => _Contenu(value),
          AsyncError(:final error) => Center(
            child: Text(ErreurApi.depuis(error).message, style: const TextStyle(fontSize: 18)),
          ),
          _ => const Center(child: CircularProgressIndicator()),
        },
      ),
    );
  }
}

class _Contenu extends StatelessWidget {
  const _Contenu(this.p);

  final Profil p;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final ch = p.chauffeur;
    final v = ch?.vehicule;
    const grand = TextStyle(fontSize: 20);
    Widget ligne(String libelle, String valeur, [Key? cle]) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Text(libelle, style: grand.copyWith(color: Colors.white70)),
          ),
          Expanded(
            child: Text(valeur, key: cle, style: grand, textAlign: TextAlign.end),
          ),
        ],
      ),
    );
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          p.nomComplet,
          key: const Key('profil-nom'),
          style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 4),
        Text(p.telephone, style: grand.copyWith(color: Colors.white70)),
        const SizedBox(height: 16),
        Encart(
          child: Column(
            children: [
              ligne(
                t.profilNote,
                ch?.noteMoyenne == null ? t.profilSansNote : ch!.noteMoyenne!.toStringAsFixed(1),
                const Key('profil-note'),
              ),
              ligne(t.profilCourses, '${p.nombreCourses}'),
              if (v != null) ...[
                ligne(t.profilTaxi, t.taxiNumero(v.numeroTaxi)),
                ligne(t.profilImmatriculation, v.immatriculation),
                ligne(t.profilFinAgrement, jour(v.agrementFin)),
              ],
              if (ch?.permisFin != null) ligne(t.profilFinPermis, jour(ch!.permisFin!)),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Text(t.profilCorrectionSupport, style: const TextStyle(color: Colors.white70)),
        const SizedBox(height: 20),
        GrosBouton(
          key: const Key('bouton-historique'),
          libelle: t.chHistoriqueTitre,
          icone: Icons.history,
          style: StyleGrosBouton.gris,
          taille: 22,
          surAppui: () => context.push('/historique'),
        ),
        const SizedBox(height: 12),
        GrosBouton(
          key: const Key('bouton-changer-mdp-profil'),
          libelle: t.mdpTitre,
          icone: Icons.lock_outline,
          style: StyleGrosBouton.gris,
          taille: 22,
          surAppui: () => context.push('/profil/mot-de-passe'),
        ),
        const SizedBox(height: 12),
        GrosBouton(
          key: const Key('bouton-confidentialite'),
          libelle: t.confidentialiteTitre,
          icone: Icons.privacy_tip_outlined,
          style: StyleGrosBouton.gris,
          taille: 22,
          surAppui: () => context.push('/confidentialite'),
        ),
      ],
    );
  }
}
