import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../reseau/erreurs.dart';
import '../temps_reel/client_temps_reel.dart';
import '../temps_reel/temps_reel_providers.dart';

/// Composants de l'app chauffeur (ENF-09) : chaque action tient en un appui sur un bouton
/// d'au moins 72 dp, sans saisie de texte. Les actions lourdes de conséquences (fin de
/// service, terminus, abandon) demandent un appui long, pour qu'un geste involontaire au
/// volant ne les déclenche pas.

/// Hauteur minimale des boutons de l'app chauffeur (ENF-09).
const hauteurMinBouton = 72.0;

const _orange = Color(0xFFF2B84B);
const _gris = Color(0xFF2A2E37);

enum StyleGrosBouton { vert, gris, orange }

class GrosBouton extends StatelessWidget {
  const GrosBouton({
    super.key,
    required this.libelle,
    this.surAppui,
    this.surAppuiLong,
    this.style = StyleGrosBouton.vert,
    this.hauteur = hauteurMinBouton,
    this.taille = 28,
    this.icone,
    this.sousTitre,
  });

  final String libelle;
  final VoidCallback? surAppui;

  /// Appui long seulement (fin de service, terminus, abandon).
  final VoidCallback? surAppuiLong;
  final StyleGrosBouton style;
  final double hauteur;
  final double taille;
  final IconData? icone;
  final String? sousTitre;

  @override
  Widget build(BuildContext context) {
    final actif = surAppui != null || surAppuiLong != null;
    final (fond, texte) = switch (style) {
      StyleGrosBouton.vert => (Couleurs.vert, Couleurs.fondSombre),
      StyleGrosBouton.gris => (_gris, Colors.white),
      StyleGrosBouton.orange => (_orange, Couleurs.fondSombre),
    };
    return Semantics(
      button: true,
      enabled: actif,
      child: Material(
        color: actif ? fond : fond.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(24),
        child: InkWell(
          borderRadius: BorderRadius.circular(24),
          onTap: surAppui == null
              ? null
              : () {
                  HapticFeedback.mediumImpact();
                  surAppui!();
                },
          onLongPress: surAppuiLong == null
              ? null
              : () {
                  HapticFeedback.heavyImpact();
                  surAppuiLong!();
                },
          child: ConstrainedBox(
            // double.infinity : le bouton remplit la place donnée par un Expanded (écran 3).
            constraints: BoxConstraints(
              minHeight: !hauteur.isFinite || hauteur < hauteurMinBouton
                  ? hauteurMinBouton
                  : hauteur,
            ),
            child: Center(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (icone != null) ...[
                          Icon(icone, color: texte, size: taille * 1.2),
                          const SizedBox(width: 12),
                        ],
                        Flexible(
                          child: Text(
                            libelle,
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: actif ? texte : texte.withValues(alpha: 0.6),
                              fontSize: taille,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (sousTitre != null) ...[
                      const SizedBox(height: 6),
                      Text(
                        sousTitre!,
                        textAlign: TextAlign.center,
                        style: TextStyle(color: texte.withValues(alpha: 0.75), fontSize: 15),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// EF-62 : chargement en échec, avec le message et « Réessayer ».
class ErreurChargement extends StatelessWidget {
  const ErreurChargement({super.key, required this.erreur, required this.relancer});

  final Object erreur;
  final VoidCallback relancer;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            ErreurApi.depuis(erreur).message,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 20),
          ),
          const SizedBox(height: 24),
          GrosBouton(
            key: const Key('bouton-reessayer'),
            libelle: AppLocalizations.of(context).reessayer,
            surAppui: relancer,
          ),
        ],
      ),
    ),
  );
}

/// Bandeau « Hors ligne · reconnexion automatique… » (maquette 5), visible seulement sans
/// temps réel.
class BandeauHorsLigne extends ConsumerWidget {
  const BandeauHorsLigne({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final etat = ref.watch(etatTempsReelProvider);
    if (etat == EtatTempsReel.connecte) return const SizedBox.shrink();
    return Container(
      key: const Key('bandeau-hors-ligne'),
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: const Color(0xFF3D2E0B),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        children: [
          const Icon(Icons.wifi_off, color: _orange),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              AppLocalizations.of(context).chHorsLigne,
              style: const TextStyle(color: _orange, fontWeight: FontWeight.w700, fontSize: 16),
            ),
          ),
        ],
      ),
    );
  }
}

/// Carte sombre des maquettes (en-têtes, résumés).
class Encart extends StatelessWidget {
  const Encart({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      color: Couleurs.surfaceSombre,
      borderRadius: BorderRadius.circular(16),
    ),
    child: child,
  );
}

/// Une erreur d'action (409 de l'API, réseau) en grand, sans bloquer l'écran.
void montrerErreur(BuildContext context, Object erreur) {
  final message = erreur is ErreurApi ? erreur.message : '$erreur';
  ScaffoldMessenger.of(context)
    ..clearSnackBars()
    ..showSnackBar(SnackBar(content: Text(message, style: const TextStyle(fontSize: 18))));
}

/// Exécute une action de l'écran et affiche son erreur éventuelle.
Future<void> executer(BuildContext context, Future<void> Function() action) async {
  try {
    await action();
  } catch (e) {
    if (context.mounted) montrerErreur(context, e);
  }
}
