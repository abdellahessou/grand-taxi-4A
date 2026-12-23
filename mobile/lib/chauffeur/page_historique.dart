import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../comptes/comptes_depot.dart';
import '../comptes/format.dart';
import '../l10n/app_localizations.dart';
import '../modeles/profil.dart';
import '../reseau/erreurs.dart';
import 'widgets_chauffeur.dart';

/// Services déjà chargés et page suivante : l'historique se charge 20 services à la fois.
class EtatHistorique {
  const EtatHistorique(this.services, this.total, this.page);

  final List<ServicePasse> services;
  final int total;
  final int page;

  bool get complet => services.length >= total;
}

final historiqueChauffeurProvider =
    AsyncNotifierProvider.autoDispose<HistoriqueNotifier, EtatHistorique>(
      HistoriqueNotifier.new,
      retry: sansReprise,
    );

class HistoriqueNotifier extends AsyncNotifier<EtatHistorique> {
  @override
  Future<EtatHistorique> build() async {
    final p = await ref.read(comptesDepotProvider).services(1);
    return EtatHistorique(p.elements, p.total, 1);
  }

  /// Page suivante, ajoutée à la fin de la liste.
  Future<void> suite() async {
    final e = state.value;
    if (e == null || e.complet || state.isLoading) return;
    final p = await ref.read(comptesDepotProvider).services(e.page + 1);
    state = AsyncData(EtatHistorique([...e.services, ...p.elements], p.total, e.page + 1));
  }
}

final detailServiceProvider = FutureProvider.autoDispose
    .family<(ServicePasse, List<ReservationPassee>), String>(
      (ref, id) => ref.watch(comptesDepotProvider).service(id),
      retry: sansReprise,
    );

/// EF-57 (6-A) : services terminés, du plus récent au plus ancien. D8 a : hors service.
class PageHistoriqueChauffeur extends ConsumerWidget {
  const PageHistoriqueChauffeur({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final h = ref.watch(historiqueChauffeurProvider);
    return Scaffold(
      appBar: AppBar(title: Text(t.chHistoriqueTitre)),
      body: switch (h) {
        AsyncData(:final value) when value.services.isEmpty => Center(
          child: Text(t.chHistoriqueVide, style: const TextStyle(fontSize: 20)),
        ),
        AsyncData(:final value) => ListView.separated(
          itemCount: value.services.length + (value.complet ? 0 : 1),
          separatorBuilder: (_, _) => const Divider(height: 1),
          itemBuilder: (_, i) {
            if (i == value.services.length) {
              return Padding(
                padding: const EdgeInsets.all(16),
                child: GrosBouton(
                  key: const Key('bouton-plus'),
                  libelle: t.chHistoriquePlus,
                  style: StyleGrosBouton.gris,
                  taille: 20,
                  surAppui: () =>
                      executer(context, ref.read(historiqueChauffeurProvider.notifier).suite),
                ),
              );
            }
            final s = value.services[i];
            return ListTile(
              key: Key('service-${s.id}'),
              minVerticalPadding: 14,
              title: Text(s.ligneNom, style: const TextStyle(fontSize: 20)),
              subtitle: Text(
                '${dateHeure(s.debut)} · ${duree(s.dureeS)}',
                style: const TextStyle(fontSize: 16),
              ),
              trailing: Text(
                t.chHistoriqueCourses(s.courses),
                style: const TextStyle(fontSize: 18),
              ),
              onTap: () => context.push('/historique/${s.id}'),
            );
          },
        ),
        AsyncError(:final error, isLoading: false) => ErreurChargement(
          erreur: error,
          relancer: () => ref.invalidate(historiqueChauffeurProvider),
        ),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}

/// EF-58 (6-A) : réservations d'un service passé, avec leur état final. Pas de données du
/// client : l'API n'en renvoie aucune.
class PageDetailService extends ConsumerWidget {
  const PageDetailService({super.key, required this.id});

  final String id;

  String _etat(AppLocalizations t, String e) => switch (e) {
    'TERMINEE' => t.etatTerminee,
    'REFUSEE' => t.etatRefusee,
    'ANNULEE' => t.etatAnnulee,
    'EXPIREE' => t.etatExpiree,
    'NON_PRESENTEE' => t.etatNonPresentee,
    _ => e,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final d = ref.watch(detailServiceProvider(id));
    return Scaffold(
      appBar: AppBar(title: Text(t.chDetailServiceTitre)),
      body: switch (d) {
        AsyncData(value: (final s, final reservations)) => ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(s.ligneNom, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            Text(
              '${dateHeure(s.debut)} → ${dateHeure(s.fin)} · ${duree(s.dureeS)}',
              style: const TextStyle(fontSize: 16, color: Colors.white70),
            ),
            const SizedBox(height: 4),
            Text(
              '${t.taxiNumero(s.numeroTaxi)} · ${t.chHistoriqueCourses(s.courses)} · '
              '${t.places(s.places)}',
              style: const TextStyle(fontSize: 16, color: Colors.white70),
            ),
            const SizedBox(height: 16),
            if (reservations.isEmpty) Text(t.chDetailAucuneReservation),
            for (final r in reservations)
              ListTile(
                key: Key('reservation-${r.id}'),
                contentPadding: EdgeInsets.zero,
                title: Text(
                  '${dateHeure(r.demandeeLe)} · ${t.places(r.nbPlaces)}',
                  style: const TextStyle(fontSize: 18),
                ),
                subtitle: r.trajetCroise ? Text(t.chTrajetCroise) : null,
                trailing: Text(_etat(t, r.etat), style: const TextStyle(fontSize: 18)),
              ),
          ],
        ),
        AsyncError(:final error, isLoading: false) => ErreurChargement(
          erreur: error,
          relancer: () => ref.invalidate(detailServiceProvider(id)),
        ),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}
