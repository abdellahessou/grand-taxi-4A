import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../carte/repeter_si_visible.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/candidat.dart' show minutesAttente;
import '../modeles/proposition.dart';
import '../reseau/erreurs.dart';
import 'attente_taxi.dart';
import 'page_places.dart' show placesMax;
import 'parcours_recherche.dart';
import 'widgets.dart';

/// Ce qui vient d'arriver à une proposition, ou le refus de l'API.
String messageAttente(AppLocalizations t, MessageAttente m) => switch (m.fin) {
  null => m.texteApi ?? '',
  EtatProposition.expiree => t.propositionExpiree(m.numeroTaxi ?? ''),
  _ => t.propositionRetiree(m.numeroTaxi ?? ''),
};

/// EF-86 : choix des places et texte clair avant de devenir visible.
class FeuilleChercheTaxi extends ConsumerStatefulWidget {
  const FeuilleChercheTaxi({super.key});

  @override
  ConsumerState<FeuilleChercheTaxi> createState() => _FeuilleChercheTaxiState();
}

class _FeuilleChercheTaxiState extends ConsumerState<FeuilleChercheTaxi> {
  int _nb = 1;
  bool _envoi = false;
  String? _erreur;

  Future<void> _activer(EtatParcours p) async {
    setState(() {
      _envoi = true;
      _erreur = null;
    });
    try {
      await ref
          .read(attenteTaxiProvider.notifier)
          .activer(Recherche(depart: p.depart!, destination: p.destination!, nbPlaces: _nb));
      // La redirection du routeur ouvre l'écran d'attente et ferme cette feuille.
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _envoi = false;
        _erreur = ErreurApi.depuis(e).message;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final style = Theme.of(context).textTheme;
    final p = ref.watch(parcoursRechercheProvider);
    return SafeArea(
      child: SingleChildScrollView(
        key: const Key('feuille-cherche'),
        padding: const EdgeInsets.fromLTRB(24, 0, 24, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(t.chercheTitre, style: style.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            Text(t.chercheVers(p.destination?.nom ?? '')),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(child: Text(t.ficheNombrePlaces, style: style.titleSmall)),
                IconButton.filledTonal(
                  key: const Key('cherche-moins'),
                  onPressed: _nb > 1 && !_envoi ? () => setState(() => _nb--) : null,
                  icon: const Icon(Icons.remove),
                ),
                SizedBox(
                  width: 48,
                  child: Text(
                    '$_nb',
                    key: const Key('cherche-places'),
                    textAlign: TextAlign.center,
                    style: style.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
                  ),
                ),
                IconButton.filledTonal(
                  key: const Key('cherche-plus'),
                  onPressed: _nb < placesMax && !_envoi ? () => setState(() => _nb++) : null,
                  icon: const Icon(Icons.add),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(t.chercheExplication, key: const Key('cherche-explication')),
            if (_erreur != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(
                  _erreur!,
                  key: const Key('cherche-erreur'),
                  style: const TextStyle(color: Couleurs.voyantErreur, fontWeight: FontWeight.w600),
                ),
              ),
            const SizedBox(height: 16),
            FilledButton(
              key: const Key('cherche-activer'),
              onPressed: _envoi || !p.pretARechercher ? null : () => _activer(p),
              child: _envoi
                  ? const SizedBox.square(
                      dimension: 22,
                      child: CircularProgressIndicator(strokeWidth: 2.5),
                    )
                  : Text(t.chercheActiver),
            ),
          ],
        ),
      ),
    );
  }
}

/// EF-86 et EF-89 : le client est visible et attend ; quand un chauffeur propose, le même écran
/// montre la proposition avec Oui et Non. L'attente est renouvelée tant que cet écran est visible,
/// y compris pendant la réponse : un « taxi déjà passé » la laisse donc en place.
class PageCherche extends ConsumerWidget {
  const PageCherche({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final e = ref.watch(attenteTaxiProvider);
    final p = e.proposition;
    return Scaffold(
      body: RepeterSiVisible(
        periode: AttenteTaxiNotifier.periode,
        action: () => ref.read(attenteTaxiProvider.notifier).renouveler(),
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: p != null
                ? _Proposition(key: ValueKey(p.id), proposition: p, echeance: e.echeance!)
                : _Attente(etat: e),
          ),
        ),
      ),
    );
  }
}

/// Contenu centré, qui défile si l'écran est trop petit, et boutons toujours visibles en bas.
class _Gabarit extends StatelessWidget {
  const _Gabarit({required this.contenu, required this.boutons});

  final List<Widget> contenu;
  final List<Widget> boutons;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Expanded(
        child: Center(
          child: SingleChildScrollView(child: Column(children: contenu)),
        ),
      ),
      const SizedBox(height: 16),
      ...boutons,
    ],
  );
}

class _Attente extends ConsumerWidget {
  const _Attente({required this.etat});

  final EtatAttenteTaxi etat;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final style = Theme.of(context).textTheme;
    final r = etat.recherche;
    if (r == null) return const SizedBox.shrink();
    final message = etat.message;
    return _Gabarit(
      contenu: [
        if (message != null)
          Container(
            key: const Key('cherche-message'),
            margin: const EdgeInsets.only(bottom: 32),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: Couleurs.voyantAttente),
            ),
            child: Row(
              children: [
                const Icon(Icons.info_outline, color: Couleurs.voyantAttente),
                const SizedBox(width: 12),
                Expanded(child: Text(messageAttente(t, message))),
              ],
            ),
          ),
        Icon(
          etat.sansReseau ? Icons.wifi_off : Icons.visibility,
          size: 72,
          color: etat.sansReseau ? Couleurs.voyantAttente : Couleurs.bleu,
        ),
        const SizedBox(height: 16),
        Text(
          etat.sansReseau ? t.chercheSansReseauTitre : t.chercheVisibleTitre,
          key: const Key('cherche-etat'),
          textAlign: TextAlign.center,
          style: style.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 12),
        Text(
          t.chercheResume(r.nbPlaces, r.destination.nom),
          textAlign: TextAlign.center,
          style: style.titleMedium,
        ),
        const SizedBox(height: 12),
        Text(
          etat.sansReseau ? t.chercheSansReseauTexte : t.chercheVisibleTexte,
          textAlign: TextAlign.center,
        ),
      ],
      boutons: [
        OutlinedButton(
          key: const Key('cherche-arreter'),
          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(56)),
          onPressed: () => ref.read(attenteTaxiProvider.notifier).arreter(),
          child: Text(t.chercheArreter),
        ),
      ],
    );
  }
}

class _Proposition extends ConsumerStatefulWidget {
  const _Proposition({super.key, required this.proposition, required this.echeance});

  final PropositionClient proposition;
  final DateTime echeance;

  @override
  ConsumerState<_Proposition> createState() => _PropositionState();
}

class _PropositionState extends ConsumerState<_Proposition> {
  bool _envoi = false;
  String? _erreur;

  Future<void> _repondre(Future<void> Function() envoyer) async {
    setState(() {
      _envoi = true;
      _erreur = null;
    });
    try {
      await envoyer();
    } catch (e) {
      if (mounted) setState(() => _erreur = ErreurApi.depuis(e).message);
    }
    if (mounted) setState(() => _envoi = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final style = Theme.of(context).textTheme;
    final p = widget.proposition;
    final notif = ref.read(attenteTaxiProvider.notifier);
    final note = p.noteChauffeur == null ? t.sansNote : t.noteChauffeur(noteFr(p.noteChauffeur!));
    return _Gabarit(
      contenu: [
        Text(
          t.propositionTitre(p.numeroTaxi, p.nbPlaces),
          key: const Key('proposition-titre'),
          textAlign: TextAlign.center,
          style: style.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 4),
        Text('${p.ligneNom} · $note', textAlign: TextAlign.center),
        const SizedBox(height: 20),
        AnneauCompteARebours(
          echeance: widget.echeance,
          duree: Duration(seconds: p.dureeS),
          maintenant: () => AttenteTaxiNotifier.maintenant(),
        ),
        const SizedBox(height: 20),
        Text(
          t.propositionPrix(dh(p.montantDh), dh(p.tarifPlaceDh)),
          key: const Key('proposition-prix'),
          textAlign: TextAlign.center,
          style: style.titleLarge?.copyWith(fontWeight: FontWeight.w800),
        ),
        if (p.tarifNuit) Text(t.propositionTarifNuit),
        const SizedBox(height: 8),
        if (p.etaS case final s?)
          Text(
            t.propositionArrivee(minutesAttente(s)),
            key: const Key('proposition-arrivee'),
            textAlign: TextAlign.center,
            style: style.titleMedium,
          ),
        // En dessous de 15 m, la précision du GPS ne permet pas de parler d'une distance.
        if (p.marcheDepartM case final m?)
          Text(m < 15 ? t.propositionSurPlace : t.propositionMarche(m)),
        if (p.arretDescente != null) Text(t.propositionDescente(p.arretDescente!)),
        if (_erreur != null)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Text(
              _erreur!,
              key: const Key('proposition-erreur'),
              textAlign: TextAlign.center,
              style: const TextStyle(color: Couleurs.voyantErreur, fontWeight: FontWeight.w600),
            ),
          ),
      ],
      boutons: [
        FilledButton(
          key: const Key('proposition-oui'),
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(72)),
          onPressed: _envoi ? null : () => _repondre(notif.accepter),
          child: Text(t.propositionOui),
        ),
        const SizedBox(height: 12),
        OutlinedButton(
          key: const Key('proposition-non'),
          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(56)),
          onPressed: _envoi ? null : () => _repondre(notif.refuser),
          child: Text(t.propositionNon),
        ),
      ],
    );
  }
}
