import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_localizations.dart';
import 'chauffeur_depot.dart';
import 'service_courant.dart';
import 'widgets_chauffeur.dart';

/// Écran 3 (maquette Chauffeur_3_Demande) : EF-16 et EF-17. La demande la plus ancienne en
/// plein écran, avec son (joué à la réception), compte à rebours et deux boutons.
/// Le compte à rebours part de l'heure de réception sur le téléphone et dure
/// expireLe − demandeeLe (deux heures du serveur) : il ne dépend pas de l'horloge du
/// téléphone. À zéro, l'écran attend l'événement EXPIREE du serveur, qui fait foi.
class PageDemande extends ConsumerStatefulWidget {
  const PageDemande({super.key});

  @override
  ConsumerState<PageDemande> createState() => _PageDemandeState();
}

class _PageDemandeState extends ConsumerState<PageDemande> {
  Timer? _minuterie;
  bool _envoi = false;

  @override
  void initState() {
    super.initState();
    _minuterie = Timer.periodic(const Duration(milliseconds: 250), (_) => setState(() {}));
  }

  @override
  void dispose() {
    _minuterie?.cancel();
    super.dispose();
  }

  Future<void> _agir(String id, ActionChauffeur action) async {
    if (_envoi) return;
    setState(() => _envoi = true);
    await executer(context, () => ref.read(serviceCourantProvider.notifier).agir(id, action));
    if (mounted) setState(() => _envoi = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final e = ref.watch(serviceCourantProvider);
    final demandes = e.demandes;
    if (demandes.isEmpty) return const Scaffold();
    final r = demandes.first;
    final s = e.service!;
    final duree = r.dureeDemande;
    final reception = e.receptions[r.id] ?? ServiceCourantNotifier.maintenant();
    final ecoule = ServiceCourantNotifier.maintenant().difference(reception);
    final reste = duree - ecoule;
    final resteS = reste.isNegative ? 0 : (reste.inMilliseconds / 1000).ceil();
    final part = duree.inMilliseconds == 0
        ? 0.0
        : (reste.inMilliseconds / duree.inMilliseconds).clamp(0.0, 1.0);
    final devant = e.abscisseM == null ? null : r.abscissePecM - e.abscisseM!;
    final lieuPec = arretProche(e.ligne, r.abscissePecM) ?? '';
    final lieuDepose = arretProche(e.ligne, r.abscisseDeposeM);

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const BandeauHorsLigne(),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
                decoration: BoxDecoration(
                  color: const Color(0xFFF2B84B),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.volume_up, color: Colors.black87),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        t.chNouvelleDemande,
                        style: const TextStyle(
                          color: Colors.black87,
                          fontSize: 22,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    if (demandes.length > 1)
                      Text(
                        t.chAutresDemandes(demandes.length - 1),
                        style: const TextStyle(color: Colors.black87, fontWeight: FontWeight.w700),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Text(
                t.chDemandePlaces(r.nbPlaces),
                key: const Key('demande-places'),
                style: const TextStyle(fontSize: 64, fontWeight: FontWeight.w900, height: 1.1),
              ),
              Text(
                devant == null ? lieuPec : t.chDemandeDevant(lieuPec, devant),
                style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
              ),
              if (lieuDepose != null)
                Text(
                  t.chDemandeVa(lieuDepose),
                  style: const TextStyle(color: Colors.white70, fontSize: 18),
                ),
              Text(
                t.chDemandeTaxi(s.placesOccupees, s.placesLibres + r.nbPlaces),
                style: const TextStyle(color: Colors.white70, fontSize: 18),
              ),
              const SizedBox(height: 12),
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: LinearProgressIndicator(
                  value: part,
                  minHeight: 12,
                  color: const Color(0xFFF2B84B),
                  backgroundColor: Colors.white12,
                ),
              ),
              const SizedBox(height: 6),
              Text(t.chExpireDans(resteS), style: const TextStyle(color: Colors.white70)),
              const SizedBox(height: 16),
              Expanded(
                flex: 3,
                child: GrosBouton(
                  key: const Key('bouton-accepter'),
                  libelle: t.chAccepter,
                  taille: 44,
                  hauteur: double.infinity,
                  surAppui: _envoi ? null : () => _agir(r.id, ActionChauffeur.accepter),
                ),
              ),
              const SizedBox(height: 12),
              Expanded(
                child: GrosBouton(
                  key: const Key('bouton-refuser'),
                  libelle: t.chRefuser,
                  style: StyleGrosBouton.gris,
                  taille: 32,
                  hauteur: double.infinity,
                  surAppui: _envoi ? null : () => _agir(r.id, ActionChauffeur.refuser),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
