import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../auth/page_mot_de_passe.dart' show messageRegle;
import '../auth/regles_mot_de_passe.dart';
import '../auth/session.dart';
import '../l10n/app_localizations.dart';
import '../reseau/erreurs.dart';

/// EF-49 / EF-60 (6-A) : inscription du client. Option B : prénom seul, obligatoire (le
/// chauffeur l'utilise pour appeler le client à la prise en charge). La case de consentement
/// renvoie à la page de confidentialité. Le code SMS de confirmation est reporté (D10 a).
class PageInscription extends ConsumerStatefulWidget {
  const PageInscription({super.key});

  @override
  ConsumerState<PageInscription> createState() => _PageInscriptionState();
}

class _PageInscriptionState extends ConsumerState<PageInscription> {
  final _formulaire = GlobalKey<FormState>();
  final _prenom = TextEditingController();
  final _telephone = TextEditingController();
  final _motDePasse = TextEditingController();
  final _confirmation = TextEditingController();
  bool _consentement = false;
  bool _consentementManquant = false;
  bool _enCours = false;
  String? _erreur;

  @override
  void dispose() {
    _prenom.dispose();
    _telephone.dispose();
    _motDePasse.dispose();
    _confirmation.dispose();
    super.dispose();
  }

  Future<void> _envoyer() async {
    final valide = _formulaire.currentState!.validate();
    setState(() => _consentementManquant = !_consentement);
    if (!valide || !_consentement) return;
    setState(() {
      _enCours = true;
      _erreur = null;
    });
    try {
      // En cas de succès, la session change et le routeur ouvre l'écran de recherche.
      await ref
          .read(sessionProvider.notifier)
          .inscrire(
            telephone: _telephone.text,
            motDePasse: _motDePasse.text,
            prenom: _prenom.text,
            consentement: _consentement,
          );
    } catch (e) {
      if (mounted) setState(() => _erreur = ErreurApi.depuis(e).message);
    } finally {
      if (mounted) setState(() => _enCours = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final erreurCouleur = Theme.of(context).colorScheme.error;
    return Scaffold(
      appBar: AppBar(title: Text(t.inscriptionTitre)),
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
                    TextFormField(
                      key: const Key('champ-prenom'),
                      controller: _prenom,
                      textCapitalization: TextCapitalization.words,
                      autofillHints: const [AutofillHints.givenName],
                      maxLength: 50,
                      decoration: InputDecoration(
                        labelText: t.champPrenom,
                        helperText: t.prenomAide,
                      ),
                      validator: (v) => (v ?? '').trim().isEmpty ? t.prenomRequis : null,
                    ),
                    const SizedBox(height: 8),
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
                      autofillHints: const [AutofillHints.newPassword],
                      decoration: InputDecoration(
                        labelText: t.champMotDePasse,
                        helperText: t.mdpRegles(mdpLongueurMin),
                      ),
                      validator: (v) {
                        final regle = regleNonRespectee(v ?? '', _telephone.text);
                        return regle == null ? null : messageRegle(t, regle);
                      },
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      key: const Key('champ-confirmation-mdp'),
                      controller: _confirmation,
                      obscureText: true,
                      decoration: InputDecoration(labelText: t.mdpConfirmationChamp),
                      validator: (v) => v != _motDePasse.text ? t.mdpDifferents : null,
                    ),
                    const SizedBox(height: 16),
                    CheckboxListTile(
                      key: const Key('case-consentement'),
                      value: _consentement,
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      onChanged: (v) => setState(() {
                        _consentement = v ?? false;
                        if (_consentement) _consentementManquant = false;
                      }),
                      title: Text(t.consentementCase),
                      subtitle: _consentementManquant
                          ? Text(t.consentementRequis, style: TextStyle(color: erreurCouleur))
                          : null,
                    ),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton(
                        key: const Key('lien-confidentialite'),
                        onPressed: () => context.push('/confidentialite'),
                        child: Text(t.confidentialiteLien),
                      ),
                    ),
                    if (_erreur != null) ...[
                      const SizedBox(height: 8),
                      Text(
                        _erreur!,
                        key: const Key('erreur-inscription'),
                        style: TextStyle(color: erreurCouleur),
                      ),
                    ],
                    const SizedBox(height: 16),
                    FilledButton(
                      key: const Key('bouton-inscription'),
                      onPressed: _enCours ? null : _envoyer,
                      child: _enCours
                          ? const SizedBox.square(
                              dimension: 24,
                              child: CircularProgressIndicator(strokeWidth: 3),
                            )
                          : Text(t.inscriptionBouton),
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
