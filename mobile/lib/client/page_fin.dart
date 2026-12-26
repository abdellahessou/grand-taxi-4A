import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';
import '../modeles/reservation.dart';
import '../reseau/erreurs.dart';
import 'client_depot.dart';
import 'reservation_courante.dart';
import 'widgets.dart';

/// Écran 6 (maquette Client_6_Fin) : course terminée, note (A1) et signalement (A2).
class PageFin extends ConsumerWidget {
  const PageFin({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final r = ref.watch(reservationCouranteProvider).reservation;
    if (r == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            const SizedBox(height: 24),
            const Icon(Icons.check_circle_rounded, size: 72, color: Color(0xFF2E9E57)),
            const SizedBox(height: 12),
            Text(
              t.finTitre,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.headlineSmall
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            Text(t.finDetail(t.places(r.nbPlaces), r.ligneNom), textAlign: TextAlign.center),
            Center(child: PrixAPayer(r)),
            // RM-09 (6-C) : fin à pied après un trajet croisé (ou une descente un peu loin).
            if ((r.marcheArriveeM ?? 0) >= 50)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  t.finMarche(r.marcheArriveeM!),
                  key: const Key('fin-marche'),
                  textAlign: TextAlign.center,
                ),
              ),
            const SizedBox(height: 32),
            BlocNotation(
              reservation: r,
              surNote: (n) => ref
                  .read(reservationCouranteProvider.notifier)
                  .appliquer(r.copierAvec(noteDonnee: n)),
            ),
            const SizedBox(height: 24),
            BoutonSignaler(reservationId: r.id),
            const SizedBox(height: 24),
            FilledButton(
              key: const Key('bouton-retour-accueil'),
              onPressed: () => ref.read(reservationCouranteProvider.notifier).terminer(),
              child: Text(t.boutonRetourAccueil),
            ),
          ],
        ),
      ),
    );
  }
}

/// A1 : cinq étoiles puis « Envoyer la note ». Une seule note par course.
class BlocNotation extends ConsumerStatefulWidget {
  const BlocNotation({super.key, required this.reservation, required this.surNote});

  final Reservation reservation;
  final ValueChanged<int> surNote;

  @override
  ConsumerState<BlocNotation> createState() => _BlocNotationState();
}

class _BlocNotationState extends ConsumerState<BlocNotation> {
  int _note = 0;
  bool _envoi = false;

  Future<void> _envoyer() async {
    setState(() => _envoi = true);
    try {
      await ref.read(clientDepotProvider).evaluer(widget.reservation.id, _note);
      widget.surNote(_note);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).remplacer(SnackBar(content: Text(ErreurApi.depuis(e).message)));
    }
    if (mounted) setState(() => _envoi = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final deja = widget.reservation.noteDonnee;
    if (deja != null) {
      return Column(
        children: [
          Etoiles(note: deja),
          Text(t.finNoteEnvoyee(deja), key: const Key('note-envoyee')),
        ],
      );
    }
    return Column(
      children: [
        Text(t.finNoter, style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        Etoiles(note: _note, surChoix: _envoi ? null : (n) => setState(() => _note = n)),
        const SizedBox(height: 12),
        FilledButton.tonal(
          key: const Key('bouton-envoyer-note'),
          onPressed: _note == 0 || _envoi ? null : _envoyer,
          child: Text(t.boutonEnvoyerNote),
        ),
      ],
    );
  }
}

/// A2 : liste fermée de motifs, un signalement par course.
class BoutonSignaler extends ConsumerWidget {
  const BoutonSignaler({super.key, required this.reservationId});

  final String reservationId;

  static String libelle(AppLocalizations t, MotifSignalement m) => switch (m) {
    MotifSignalement.conduiteDangereuse => t.motifConduiteDangereuse,
    MotifSignalement.comportement => t.motifComportement,
    MotifSignalement.tarifNonRespecte => t.motifTarifNonRespecte,
    MotifSignalement.absentAuRendezVous => t.motifAbsentAuRendezVous,
    MotifSignalement.autre => t.motifAutre,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    return TextButton.icon(
      key: const Key('bouton-signaler'),
      icon: const Icon(Icons.flag_outlined),
      label: Text(t.boutonSignaler),
      onPressed: () async {
        final messager = ScaffoldMessenger.of(context);
        final motif = await showModalBottomSheet<MotifSignalement>(
          context: context,
          builder: (c) => SafeArea(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                ListTile(title: Text(t.signalerTitre)),
                for (final m in MotifSignalement.values)
                  ListTile(
                    key: Key('motif-${m.api}'),
                    title: Text(libelle(t, m)),
                    onTap: () => Navigator.pop(c, m),
                  ),
              ],
            ),
          ),
        );
        if (motif == null) return;
        try {
          await ref.read(clientDepotProvider).signaler(reservationId, motif);
          messager.remplacer(SnackBar(content: Text(t.signalementEnvoye)));
        } catch (e) {
          messager.remplacer(SnackBar(content: Text(ErreurApi.depuis(e).message)));
        }
      },
    );
  }
}
