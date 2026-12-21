import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../carte/lignes_depot.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/candidat.dart';
import '../modeles/ligne.dart';
import '../reseau/erreurs.dart';
import 'parcours_recherche.dart';
import 'widgets.dart';

/// Écran 2 (maquette Client_2_Taxis) : candidats classés par l'API (temps d'attente, puis
/// note). Un taxi dont la position n'est plus à jour est grisé et ne peut pas être choisi.
class PageTaxis extends ConsumerWidget {
  const PageTaxis({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final p = ref.watch(parcoursRechercheProvider);
    final lignes = ref.watch(lignesProvider).value ?? const <LigneDetail>[];
    final r = p.resultat;
    final depart = p.departArret?.nom ?? t.departPosition;

    Widget corps;
    if (p.recherche && r == null) {
      corps = const Center(child: CircularProgressIndicator());
    } else if (p.erreurRecherche != null) {
      corps = _Vide(
        texte: ErreurApi.depuis(p.erreurRecherche!).message,
        action: () => ref.read(parcoursRechercheProvider.notifier).rechercher(),
      );
    } else if (r == null || r.lignes.isEmpty) {
      corps = _Vide(texte: t.aucuneLigne);
    } else {
      // EF-13 : tarif de la (des) ligne(s) trouvée(s).
      final tarifs = [
        for (final l in r.lignes) ...lignes.where((d) => d.resume.id == l.id).map((d) => d.resume),
      ];
      corps = RefreshIndicator(
        onRefresh: () => ref.read(parcoursRechercheProvider.notifier).rechercher(),
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (r.candidats.isEmpty) ...[
              const SizedBox(height: 32),
              Text(t.aucunTaxi, textAlign: TextAlign.center),
              const SizedBox(height: 4),
              Text(t.taxisStation, textAlign: TextAlign.center),
              const SizedBox(height: 16),
            ],
            for (final c in r.candidats)
              _CarteTaxi(
                candidat: c,
                surChoix: c.nonAJour
                    ? null
                    : () {
                        ref.read(parcoursRechercheProvider.notifier).choisir(c);
                        context.push('/places');
                      },
              ),
            const SizedBox(height: 8),
            for (final l in tarifs) _Tarif(l),
          ],
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(t.taxisTitre(p.destination?.nom ?? '')),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(24),
          child: Padding(
            padding: const EdgeInsets.only(left: 16, bottom: 8),
            child: Align(alignment: Alignment.centerLeft, child: Text(t.taxisSousTitre(depart))),
          ),
        ),
        actions: [
          IconButton(
            key: const Key('bouton-actualiser'),
            tooltip: t.actualiser,
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.read(parcoursRechercheProvider.notifier).rechercher(),
          ),
        ],
      ),
      body: corps,
    );
  }
}

class _CarteTaxi extends StatelessWidget {
  const _CarteTaxi({required this.candidat, required this.surChoix});

  final Candidat candidat;
  final VoidCallback? surChoix;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final c = candidat;
    final grise = c.nonAJour;
    final note = c.noteChauffeur == null ? t.sansNote : t.noteChauffeur(noteFr(c.noteChauffeur!));
    return Opacity(
      opacity: grise ? 0.5 : 1,
      child: Card(
        key: Key('taxi-${c.numeroTaxi}'),
        margin: const EdgeInsets.only(bottom: 10),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: surChoix,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                SizedBox(
                  width: 56,
                  child: Column(
                    children: [
                      Text(
                        '${c.etaMin}',
                        style: Theme.of(context).textTheme.headlineMedium
                            ?.copyWith(fontWeight: FontWeight.w800, color: Couleurs.bleu),
                      ),
                      Text(t.minutes),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        t.taxiNumero(c.numeroTaxi),
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      Text('${c.ligneNom} · $note'),
                      // RM-09 (6-C) : fin à pied, au choix du client.
                      if (c.trajetCroise)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text(
                            t.trajetCroise(c.marcheArriveeM),
                            key: const Key('etiquette-ligne-croisee'),
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                        ),
                      if (c.marcheMin > 0)
                        Text(t.marcheMinutes(c.marcheMin), key: const Key('marche-totale')),
                      if (grise)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text(
                            t.nonAJour(c.ageS),
                            style: const TextStyle(color: Couleurs.voyantErreur),
                          ),
                        ),
                    ],
                  ),
                ),
                Column(
                  children: [
                    Text(
                      '${c.placesLibres}',
                      style: Theme.of(context).textTheme.titleLarge
                          ?.copyWith(fontWeight: FontWeight.w800),
                    ),
                    Text(t.placesUnite(c.placesLibres)),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Tarif extends StatelessWidget {
  const _Tarif(this.ligne);

  final LigneResume ligne;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    String dh(double v) => v.toStringAsFixed(v.truncateToDouble() == v ? 0 : 2);
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Text(
        '${ligne.nom} · ${t.tarifIndicatif(dh(ligne.tarifDh))}'
        '${ligne.tarifNuitDh == null ? '' : ' ${t.tarifNuit(dh(ligne.tarifNuitDh!))}'}',
        style: Theme.of(context).textTheme.bodySmall,
      ),
    );
  }
}

class _Vide extends StatelessWidget {
  const _Vide({required this.texte, this.action});

  final String texte;
  final VoidCallback? action;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(texte, textAlign: TextAlign.center),
            if (action != null) ...[
              const SizedBox(height: 12),
              FilledButton(onPressed: action, child: Text(AppLocalizations.of(context).reessayer)),
            ],
          ],
        ),
      ),
    );
  }
}
