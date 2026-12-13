import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';
import '../reseau/erreurs.dart';
import 'reservation_courante.dart';
import 'widgets.dart';

/// Écran 4 (maquette Client_4_Attente) : demande envoyée, compte à rebours (D2 a).
/// À zéro, l'écran n'invente rien : il attend l'événement EXPIREE du serveur, qui fait foi.
class PageAttente extends ConsumerWidget {
  const PageAttente({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final e = ref.watch(reservationCouranteProvider);
    final r = e.reservation;
    if (r == null || e.echeance == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            children: [
              const Spacer(),
              AnneauCompteARebours(
                echeance: e.echeance!,
                duree: r.dureeDemande,
                maintenant: () => ReservationCouranteNotifier.maintenant(),
              ),
              const SizedBox(height: 32),
              Text(
                t.attenteTitre,
                style: Theme.of(context).textTheme.headlineSmall
                    ?.copyWith(fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 12),
              Text(t.attenteTexte(r.numeroTaxi, r.nbPlaces), textAlign: TextAlign.center),
              const SizedBox(height: 8),
              Text(
                t.attenteExpiration,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const Spacer(),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  key: const Key('bouton-annuler'),
                  onPressed: () => annulerAvecConfirmation(context, ref),
                  child: Text(t.boutonAnnulerDemande),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// EF-08 : annulation confirmée par une boîte de dialogue (geste irréversible).
Future<void> annulerAvecConfirmation(BuildContext context, WidgetRef ref) async {
  final t = AppLocalizations.of(context);
  final messager = ScaffoldMessenger.of(context);
  final oui = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(t.annulerConfirmer),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: Text(t.annulerNon)),
        FilledButton(
          key: const Key('confirmer-annulation'),
          onPressed: () => Navigator.pop(c, true),
          child: Text(t.annulerOui),
        ),
      ],
    ),
  );
  if (oui != true) return;
  try {
    await ref.read(reservationCouranteProvider.notifier).annuler();
  } catch (e) {
    // Ex. 409 : le chauffeur a accepté ou le client est monté entre-temps.
    messager.remplacer(SnackBar(content: Text(ErreurApi.depuis(e).message)));
    await ref.read(reservationCouranteProvider.notifier).recharger();
  }
}
