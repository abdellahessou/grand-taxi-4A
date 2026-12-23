import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';
import '../modeles/reservation.dart';
import '../reseau/erreurs.dart';
import 'client_depot.dart';
import 'page_fin.dart';
import 'widgets.dart';

/// EF-10 : les 50 dernières réservations (GET /reservations).
final historiqueProvider = FutureProvider.autoDispose<List<Reservation>>(
  (ref) => ref.watch(clientDepotProvider).historique(),
  retry: sansReprise,
);

final detailReservationProvider = FutureProvider.autoDispose.family<Reservation, String>(
  (ref, id) => ref.watch(clientDepotProvider).detail(id),
  retry: sansReprise,
);

String _date(DateTime d) {
  final l = d.toLocal();
  String deux(int n) => n.toString().padLeft(2, '0');
  return '${deux(l.day)}/${deux(l.month)}/${l.year} ${deux(l.hour)}:${deux(l.minute)}';
}

class PageHistorique extends ConsumerWidget {
  const PageHistorique({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final h = ref.watch(historiqueProvider);
    return Scaffold(
      appBar: AppBar(title: Text(t.historiqueTitre)),
      body: switch (h) {
        AsyncData(:final value) when value.isEmpty => Center(child: Text(t.historiqueVide)),
        AsyncData(:final value) => RefreshIndicator(
          onRefresh: () => ref.refresh(historiqueProvider.future),
          child: ListView.separated(
            itemCount: value.length,
            separatorBuilder: (_, _) => const Divider(height: 1),
            itemBuilder: (_, i) {
              final r = value[i];
              return ListTile(
                key: Key('historique-${r.id}'),
                title: Text('${r.ligneNom} · ${t.taxiNumero(r.numeroTaxi)}'),
                subtitle: Text('${_date(r.demandeeLe)} · ${t.places(r.nbPlaces)}'),
                trailing: PastilleEtat(r.etat),
                onTap: () => context.push('/historique/${r.id}'),
              );
            },
          ),
        ),
        AsyncError(:final error, isLoading: false) => ErreurChargement(
          erreur: error,
          relancer: () => ref.invalidate(historiqueProvider),
        ),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}

class PageDetailReservation extends ConsumerWidget {
  const PageDetailReservation({super.key, required this.id});

  final String id;

  String _acteur(AppLocalizations t, String a) => switch (a) {
    'CLIENT' => t.acteurClient,
    'CHAUFFEUR' => t.acteurChauffeur,
    _ => t.acteurSysteme,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final d = ref.watch(detailReservationProvider(id));
    return Scaffold(
      appBar: AppBar(title: Text(t.historiqueTitre)),
      body: switch (d) {
        AsyncData(value: final r) => ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    '${r.ligneNom} · ${t.taxiNumero(r.numeroTaxi)}',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                PastilleEtat(r.etat),
              ],
            ),
            Text('${_date(r.demandeeLe)} · ${t.places(r.nbPlaces)}'),
            const SizedBox(height: 16),
            Text(t.historiqueTransitions, style: Theme.of(context).textTheme.titleSmall),
            for (final tr in r.transitions)
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                title: Text(libelleEtat(t, tr.vers)),
                subtitle: Text(_acteur(t, tr.acteur)),
                trailing: Text(_date(tr.horodatage)),
              ),
            if (r.etat == EtatReservation.terminee) ...[
              const SizedBox(height: 16),
              BlocNotation(
                reservation: r,
                surNote: (_) {
                  ref.invalidate(detailReservationProvider(id));
                  ref.invalidate(historiqueProvider);
                },
              ),
            ],
            if (r.transitions.any((x) => x.vers == EtatReservation.acceptee)) ...[
              const SizedBox(height: 8),
              BoutonSignaler(reservationId: r.id),
            ],
          ],
        ),
        AsyncError(:final error, isLoading: false) => ErreurChargement(
          erreur: error,
          relancer: () => ref.invalidate(detailReservationProvider(id)),
        ),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}
