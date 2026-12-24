import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../auth/session.dart';
import '../comptes/comptes_depot.dart';
import '../comptes/format.dart';
import '../l10n/app_localizations.dart';
import '../reseau/erreurs.dart';
import 'widgets.dart';

/// EF-55 (6-A) : profil du client. Le prénom et le numéro ne se modifient pas dans l'app
/// (le numéro est l'identifiant) ; on peut changer le mot de passe, relire la page de
/// confidentialité et supprimer son compte (D7 a : anonymisation).
class PageProfilClient extends ConsumerWidget {
  const PageProfilClient({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final p = ref.watch(profilProvider);
    return Scaffold(
      appBar: AppBar(
        title: Text(t.profilTitre),
        // Disponible même si le profil ne se charge pas (hors ligne).
        actions: [
          IconButton(
            key: const Key('bouton-deconnexion'),
            tooltip: t.boutonDeconnexion,
            icon: const Icon(Icons.logout),
            onPressed: () => ref.read(sessionProvider.notifier).deconnecter(),
          ),
        ],
      ),
      body: switch (p) {
        AsyncData(:final value) => ListView(
          children: [
            ListTile(
              key: const Key('profil-nom'),
              leading: const Icon(Icons.person_outline),
              title: Text(value.prenom ?? ''),
              subtitle: Text(value.telephone),
            ),
            ListTile(
              leading: const Icon(Icons.local_taxi_outlined),
              title: Text(t.profilCourses),
              trailing: Text('${value.nombreCourses}'),
            ),
            ListTile(
              leading: const Icon(Icons.event_outlined),
              title: Text(t.profilMembreDepuis),
              trailing: Text(dateHeure(value.creeLe).split(' ').first),
            ),
            const Divider(),
            ListTile(
              key: const Key('bouton-changer-mdp-profil'),
              leading: const Icon(Icons.lock_outline),
              title: Text(t.mdpTitre),
              onTap: () => context.push('/profil/mot-de-passe'),
            ),
            ListTile(
              leading: const Icon(Icons.privacy_tip_outlined),
              title: Text(t.confidentialiteTitre),
              onTap: () => context.push('/confidentialite'),
            ),
            ListTile(
              key: const Key('bouton-supprimer-compte'),
              leading: Icon(Icons.delete_outline, color: Theme.of(context).colorScheme.error),
              title: Text(
                t.suppressionTitre,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
              onTap: () =>
                  showDialog<void>(context: context, builder: (_) => const _DialogueSuppression()),
            ),
          ],
        ),
        AsyncError(:final error, isLoading: false) => ErreurChargement(
          erreur: error,
          relancer: () => ref.invalidate(profilProvider),
        ),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}

/// Confirmation par le mot de passe : une suppression ne se fait pas par un appui distrait.
class _DialogueSuppression extends ConsumerStatefulWidget {
  const _DialogueSuppression();

  @override
  ConsumerState<_DialogueSuppression> createState() => _DialogueSuppressionState();
}

class _DialogueSuppressionState extends ConsumerState<_DialogueSuppression> {
  final _motDePasse = TextEditingController();
  bool _enCours = false;
  String? _erreur;

  @override
  void dispose() {
    _motDePasse.dispose();
    super.dispose();
  }

  Future<void> _supprimer() async {
    if (_motDePasse.text.isEmpty) return;
    setState(() {
      _enCours = true;
      _erreur = null;
    });
    try {
      final navigateur = Navigator.of(context);
      await ref.read(sessionProvider.notifier).supprimerCompte(_motDePasse.text);
      navigateur.pop();
    } catch (e) {
      if (mounted) setState(() => _erreur = ErreurApi.depuis(e).message);
    } finally {
      if (mounted) setState(() => _enCours = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    return AlertDialog(
      title: Text(t.suppressionTitre),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(t.suppressionExplication),
          const SizedBox(height: 16),
          TextField(
            key: const Key('champ-mdp-suppression'),
            controller: _motDePasse,
            obscureText: true,
            decoration: InputDecoration(labelText: t.champMotDePasse),
          ),
          if (_erreur != null) ...[
            const SizedBox(height: 12),
            Text(
              _erreur!,
              key: const Key('erreur-suppression'),
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ],
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(t.annuler)),
        FilledButton(
          key: const Key('bouton-confirmer-suppression'),
          style: FilledButton.styleFrom(backgroundColor: Theme.of(context).colorScheme.error),
          onPressed: _enCours ? null : _supprimer,
          child: Text(t.suppressionBouton),
        ),
      ],
    );
  }
}
