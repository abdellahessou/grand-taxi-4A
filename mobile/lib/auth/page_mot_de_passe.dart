import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';
import '../reseau/erreurs.dart';
import 'regles_mot_de_passe.dart';
import 'session.dart';

/// Message d'une règle D9 a non respectée.
String messageRegle(AppLocalizations t, RegleMotDePasse r) => switch (r) {
  RegleMotDePasse.tropCourt => t.mdpTropCourt(mdpLongueurMin),
  RegleMotDePasse.tropLong => t.mdpTropLong(mdpLongueurMax),
  RegleMotDePasse.egalTelephone => t.mdpEgalTelephone,
};

/// EF-51 (6-A) : changement du mot de passe.
///
/// [obligatoire] : après une connexion avec un mot de passe temporaire (RM-20). L'écran est
/// alors le seul ouvert ; on ne peut que changer le mot de passe ou se déconnecter. Sinon
/// (EF-55, EF-56) : depuis le profil, avec un bouton retour. Dans les deux cas l'ancien mot
/// de passe est redemandé : l'API le vérifie.
class PageMotDePasse extends ConsumerStatefulWidget {
  const PageMotDePasse({super.key, this.obligatoire = false});

  final bool obligatoire;

  @override
  ConsumerState<PageMotDePasse> createState() => _PageMotDePasseState();
}

class _PageMotDePasseState extends ConsumerState<PageMotDePasse> {
  final _formulaire = GlobalKey<FormState>();
  final _ancien = TextEditingController();
  final _nouveau = TextEditingController();
  final _confirmation = TextEditingController();
  bool _enCours = false;
  String? _erreur;

  @override
  void dispose() {
    _ancien.dispose();
    _nouveau.dispose();
    _confirmation.dispose();
    super.dispose();
  }

  String get _telephone => switch (ref.read(sessionProvider)) {
    SessionConnectee(:final utilisateur) => utilisateur.telephone,
    _ => '',
  };

  Future<void> _envoyer() async {
    if (!_formulaire.currentState!.validate()) return;
    final t = AppLocalizations.of(context);
    setState(() {
      _enCours = true;
      _erreur = null;
    });
    try {
      await ref.read(sessionProvider.notifier).changerMotDePasse(_ancien.text, _nouveau.text);
      if (!mounted) return;
      // Changement obligatoire : le routeur ouvre l'app tout seul. Sinon retour au profil.
      if (!widget.obligatoire) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(t.mdpChange)));
        context.pop();
      }
    } catch (e) {
      if (mounted) setState(() => _erreur = ErreurApi.depuis(e).message);
    } finally {
      if (mounted) setState(() => _enCours = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(t.mdpTitre),
        automaticallyImplyLeading: !widget.obligatoire,
        actions: [
          if (widget.obligatoire)
            IconButton(
              key: const Key('bouton-deconnexion'),
              tooltip: t.boutonDeconnexion,
              icon: const Icon(Icons.logout),
              onPressed: () => ref.read(sessionProvider.notifier).deconnecter(),
            ),
        ],
      ),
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
                    if (widget.obligatoire) ...[
                      Text(
                        t.mdpObligatoireExplication,
                        key: const Key('mdp-obligatoire'),
                        style: Theme.of(context).textTheme.bodyLarge,
                      ),
                      const SizedBox(height: 24),
                    ],
                    TextFormField(
                      key: const Key('champ-ancien-mdp'),
                      controller: _ancien,
                      obscureText: true,
                      autofillHints: const [AutofillHints.password],
                      decoration: InputDecoration(
                        labelText: widget.obligatoire ? t.mdpTemporaireChamp : t.mdpActuelChamp,
                      ),
                      validator: (v) => (v ?? '').isEmpty ? t.motDePasseRequis : null,
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      key: const Key('champ-nouveau-mdp'),
                      controller: _nouveau,
                      obscureText: true,
                      autofillHints: const [AutofillHints.newPassword],
                      decoration: InputDecoration(
                        labelText: t.mdpNouveauChamp,
                        helperText: t.mdpRegles(mdpLongueurMin),
                      ),
                      validator: (v) {
                        final regle = regleNonRespectee(v ?? '', _telephone);
                        if (regle != null) return messageRegle(t, regle);
                        if (v == _ancien.text) return t.mdpIdentique;
                        return null;
                      },
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      key: const Key('champ-confirmation-mdp'),
                      controller: _confirmation,
                      obscureText: true,
                      decoration: InputDecoration(labelText: t.mdpConfirmationChamp),
                      validator: (v) => v != _nouveau.text ? t.mdpDifferents : null,
                      onFieldSubmitted: (_) => _envoyer(),
                    ),
                    if (_erreur != null) ...[
                      const SizedBox(height: 16),
                      Text(
                        _erreur!,
                        key: const Key('erreur-mdp'),
                        style: TextStyle(color: Theme.of(context).colorScheme.error),
                      ),
                    ],
                    const SizedBox(height: 24),
                    FilledButton(
                      key: const Key('bouton-changer-mdp'),
                      onPressed: _enCours ? null : _envoyer,
                      child: _enCours
                          ? const SizedBox.square(
                              dimension: 24,
                              child: CircularProgressIndicator(strokeWidth: 3),
                            )
                          : Text(t.mdpBouton),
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
