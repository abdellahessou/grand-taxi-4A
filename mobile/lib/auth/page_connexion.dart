import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../app/dependances.dart';
import '../config/saveur.dart';
import '../l10n/app_localizations.dart';
import '../reseau/erreurs.dart';
import 'session.dart';

/// Écran de connexion, commun aux deux apps. Le chauffeur se connecte avant de prendre
/// le volant : la saisie de texte n'existe pas une fois le service démarré (ENF-09, 5C).
class PageConnexion extends ConsumerStatefulWidget {
  const PageConnexion({super.key});

  @override
  ConsumerState<PageConnexion> createState() => _PageConnexionState();
}

class _PageConnexionState extends ConsumerState<PageConnexion> {
  final _formulaire = GlobalKey<FormState>();
  final _telephone = TextEditingController();
  final _motDePasse = TextEditingController();
  bool _enCours = false;
  String? _erreur;

  @override
  void dispose() {
    _telephone.dispose();
    _motDePasse.dispose();
    super.dispose();
  }

  Future<void> _envoyer() async {
    if (!_formulaire.currentState!.validate()) return;
    final t = AppLocalizations.of(context);
    setState(() {
      _enCours = true;
      _erreur = null;
    });
    try {
      await ref.read(sessionProvider.notifier).connecter(_telephone.text, _motDePasse.text);
    } on MauvaiseApp catch (e) {
      final app = e.role == 'CHAUFFEUR' ? t.appChauffeur : t.appClient;
      // Libellé du rôle, jamais le code de l'API (CLIENT, ADMIN…).
      final role = switch (e.role) {
        'CHAUFFEUR' => t.appChauffeur,
        'ADMIN' => t.roleAdmin,
        'SUPPORT' => t.roleSupport,
        _ => t.appClient,
      };
      setState(() => _erreur = t.mauvaiseApp(role, app));
    } catch (e) {
      if (mounted) setState(() => _erreur = ErreurApi.depuis(e).message);
    } finally {
      if (mounted) setState(() => _enCours = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final expiree = ref.watch(sessionProvider.select((s) => s is SessionDeconnectee && s.expiree));
    final chauffeur = ref.watch(saveurProvider) == Saveur.chauffeur;
    final titre = chauffeur ? t.titreChauffeur : t.titreClient;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _formulaire,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Thème clair (client) ou sombre (chauffeur) : le logo a une version pour chacun.
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: Image.asset(
                        Theme.of(context).brightness == Brightness.dark
                            ? 'assets/logo/taxikbir-logo-fond-sombre.png'
                            : 'assets/logo/taxikbir-logo.png',
                        key: const Key('logo'),
                        width: 220,
                        excludeFromSemantics: true, // le titre juste dessous dit déjà le nom
                      ),
                    ),
                    const SizedBox(height: 24),
                    Text(titre, style: Theme.of(context).textTheme.labelLarge),
                    const SizedBox(height: 8),
                    Text(t.connexionTitre, style: Theme.of(context).textTheme.headlineLarge),
                    const SizedBox(height: 24),
                    if (expiree && _erreur == null) ...[
                      Text(
                        t.sessionExpiree,
                        style: TextStyle(color: Theme.of(context).colorScheme.error),
                      ),
                      const SizedBox(height: 16),
                    ],
                    TextFormField(
                      key: const Key('champ-telephone'),
                      controller: _telephone,
                      keyboardType: TextInputType.phone,
                      autofillHints: const [AutofillHints.telephoneNumber],
                      decoration: InputDecoration(labelText: t.champTelephone),
                      validator: (v) => (v ?? '').trim().isEmpty ? t.telephoneRequis : null,
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      key: const Key('champ-mot-de-passe'),
                      controller: _motDePasse,
                      obscureText: true,
                      autofillHints: const [AutofillHints.password],
                      decoration: InputDecoration(labelText: t.champMotDePasse),
                      validator: (v) => (v ?? '').isEmpty ? t.motDePasseRequis : null,
                      onFieldSubmitted: (_) => _envoyer(),
                    ),
                    if (_erreur != null) ...[
                      const SizedBox(height: 16),
                      Text(
                        _erreur!,
                        key: const Key('erreur-connexion'),
                        style: TextStyle(color: Theme.of(context).colorScheme.error),
                      ),
                    ],
                    const SizedBox(height: 24),
                    FilledButton(
                      key: const Key('bouton-connexion'),
                      onPressed: _enCours ? null : _envoyer,
                      child: _enCours
                          ? const SizedBox.square(
                              dimension: 24,
                              child: CircularProgressIndicator(strokeWidth: 3),
                            )
                          : Text(t.boutonConnexion),
                    ),
                    const SizedBox(height: 12),
                    // RM-19 (6-A) : seul le client crée son compte ; celui du chauffeur est
                    // créé par l'administration, qui lui donne un mot de passe temporaire.
                    if (chauffeur) ...[
                      Text(
                        t.connexionChauffeurAide,
                        key: const Key('aide-chauffeur'),
                        textAlign: TextAlign.center,
                      ),
                      // 6-E : le client trouve ce lien sur l'écran d'inscription.
                      TextButton(
                        key: const Key('lien-confidentialite'),
                        onPressed: _enCours ? null : () => context.push('/confidentialite'),
                        child: Text(t.confidentialiteLien),
                      ),
                    ] else
                      TextButton(
                        key: const Key('lien-inscription'),
                        onPressed: _enCours ? null : () => context.push('/inscription'),
                        child: Text(t.lienInscription),
                      ),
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
