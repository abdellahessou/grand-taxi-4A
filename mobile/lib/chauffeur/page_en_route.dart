import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../carte/marqueurs_ecartes.dart';
import '../carte/repeter_si_visible.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/proposition.dart';
import '../temps_reel/client_temps_reel.dart';
import '../temps_reel/temps_reel_providers.dart';
import 'carte_chauffeur.dart';
import 'clients_attente.dart';
import 'fiche_client.dart';
import 'service_courant.dart';
import 'widgets_chauffeur.dart';

/// Écran 2 (maquette Chauffeur_2_EnRoute) : la carte de la ligne (EF-85), puis les places libres
/// en grand, MONTÉ / DESCENDU (EF-18) et la fin de service par appui long (EF-26). La carte prend
/// la hauteur qui reste ; les commandes gardent leur place en bas de l'écran, à portée du pouce.
/// Selon la situation, le panneau montre aussi :
/// - au-dessus des places, un client en attente à qui proposer (EF-87, EF-88) ;
/// - la prochaine dépose d'un client à bord, avec DÉPOSÉ (EF-21, maquette 5, D5 a) ;
/// - près de la fin du tracé, le terminus (D6 a), puis la ligne du sens inverse (RM-13).
class PageEnRoute extends ConsumerWidget {
  const PageEnRoute({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final e = ref.watch(serviceCourantProvider);
    final notif = ref.read(serviceCourantProvider.notifier);
    final connecte = ref.watch(etatTempsReelProvider) == EtatTempsReel.connecte;
    final s = e.service;
    if (s == null) return const SizedBox.shrink();
    final prochaine = e.aBord.firstOrNull;
    final attente = ref.watch(clientsAttenteProvider);
    final notifAttente = ref.read(clientsAttenteProvider.notifier);
    // Ordre fixe, pas celui des distances : les marqueurs écartés ne changent pas de place.
    final clients = [...attente.clients]..sort((a, b) => a.attenteId.compareTo(b.attenteId));
    ref.listen(clientsAttenteProvider.select((x) => x.derniereFin), (_, fin) {
      final texte = switch (fin?.etat) {
        EtatProposition.refusee => t.chPropositionRefusee,
        EtatProposition.expiree => t.chPropositionExpiree,
        EtatProposition.annulee => t.chPropositionAnnulee,
        // Oui : l'écran de prise en charge s'ouvre avec la réservation.
        _ => null,
      };
      if (texte == null) return;
      annoncer(context, texte, enHaut: true);
    });

    return RepeterSiVisible(
      action: notifAttente.actualiser,
      child: Scaffold(
        body: SafeArea(
          child: LayoutBuilder(
            builder: (context, place) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const BandeauHorsLigne(),
                      // RM-16 (6-C) : bandeau visuel seulement (version réduite du plan : pas de son).
                      if (e.enDeviation)
                        Container(
                          key: const Key('bandeau-deviation'),
                          margin: const EdgeInsets.only(bottom: 12),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF2B84B),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Text(
                            t.chDeviation,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              color: Colors.black,
                              fontSize: 20,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      Row(
                        children: [
                          Icon(
                            Icons.circle,
                            size: 16,
                            color: connecte ? Couleurs.vert : Couleurs.voyantAttente,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              t.chEnService(e.ligne?.resume.nom ?? ''),
                              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: e.ligne == null
                        ? const SizedBox.shrink()
                        : CarteChauffeur(
                            ligne: e.ligne!,
                            position: e.fix?.position,
                            clients: [
                              for (final c in clients) c.pointMontee,
                              if (attente.proposition != null) attente.proposition!.pointMontee,
                            ],
                            couches: [
                              MarqueursEcartes(
                                taille: tailleMarqueurClient,
                                reserves: [if (e.fix != null) e.fix!.position],
                                marqueurs: [
                                  if (attente.proposition case final p?)
                                    marqueurProposition(
                                      p,
                                      distanceM: math.max(
                                        0,
                                        p.abscisseMonteeM - (e.abscisseM ?? 0),
                                      ),
                                    ),
                                  for (final c in clients)
                                    marqueurClientEnAttente(
                                      client: c,
                                      choisi:
                                          attente.proposition == null &&
                                          c.attenteId == attente.affiche?.attenteId,
                                      surAppui: () => notifAttente.choisir(c.attenteId),
                                    ),
                                ],
                              ),
                            ],
                          ),
                  ),
                ),
                // Au plus 62 % de l'écran : il reste toujours une carte lisible. Au-delà (dépose et
                // terminus en même temps), ce panneau défile.
                ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: place.maxHeight * 0.62),
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (e.ligneInverse != null) ...[
                          _PropositionInverse(e: e),
                          const SizedBox(height: 8),
                        ],
                        FicheClient(connecte: connecte),
                        Row(
                          children: [
                            Text(
                              '${s.placesLibres}',
                              key: const Key('places-libres'),
                              style: const TextStyle(
                                fontSize: 96,
                                fontWeight: FontWeight.w900,
                                height: 1,
                              ),
                            ),
                            const SizedBox(width: 16),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    t.chPlacesLibres,
                                    style: const TextStyle(
                                      fontSize: 20,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  Text(
                                    t.chResumePlaces(s.placesOccupees, s.placesReservees),
                                    style: const TextStyle(color: Colors.white70, fontSize: 18),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: GrosBouton(
                                key: const Key('bouton-monte'),
                                libelle: t.chMonte,
                                style: StyleGrosBouton.gris,
                                hauteur: 104,
                                taille: 26,
                                surAppui: connecte && s.placesLibres > 0
                                    ? () => executer(
                                        context,
                                        () => notif.corrigerPlaces(1),
                                        enHaut: true,
                                      )
                                    : null,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: GrosBouton(
                                key: const Key('bouton-descendu'),
                                libelle: t.chDescendu,
                                style: StyleGrosBouton.gris,
                                hauteur: 104,
                                taille: 26,
                                surAppui: connecte && s.placesOccupees > 0
                                    ? () => executer(
                                        context,
                                        () => notif.corrigerPlaces(-1),
                                        enHaut: true,
                                      )
                                    : null,
                              ),
                            ),
                          ],
                        ),
                        if (!connecte || (prochaine == null && !e.presDuTerminus))
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Text(
                              connecte ? t.chAideMonteDescendu : t.chHorsLigneMonte,
                              textAlign: TextAlign.center,
                              style: const TextStyle(color: Colors.white60, fontSize: 15),
                            ),
                          ),
                        if (prochaine != null) ...[
                          const SizedBox(height: 16),
                          Encart(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  t.chDeposeTitre(
                                    arretProche(e.ligne, prochaine.abscisseDeposeM) ??
                                        '${prochaine.abscisseDeposeM} m',
                                  ),
                                  style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
                                ),
                                Text(
                                  t.chDeposeDetail(prochaine.nbPlaces),
                                  style: const TextStyle(color: Colors.white70, fontSize: 16),
                                ),
                                const SizedBox(height: 8),
                                Text(t.chDeposeAide, style: const TextStyle(color: Colors.white60)),
                              ],
                            ),
                          ),
                          const SizedBox(height: 12),
                          GrosBouton(
                            key: const Key('bouton-depose'),
                            libelle: t.chDepose,
                            hauteur: 120,
                            taille: 34,
                            surAppui: () => executer(context, () async {
                              final partie = await notif.deposer(prochaine.id);
                              if (!context.mounted) return;
                              annoncer(
                                context,
                                partie ? t.chDeposeEnvoyee : t.chDeposeEnFile,
                                enHaut: true,
                              );
                            }, enHaut: true),
                          ),
                        ],
                        if (e.deposesEnAttente.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Text(
                              t.chDeposesEnAttente(e.deposesEnAttente.length),
                              key: const Key('deposes-en-attente'),
                              textAlign: TextAlign.center,
                              style: const TextStyle(color: Color(0xFFF2B84B), fontSize: 16),
                            ),
                          ),
                        if (e.presDuTerminus && e.ligneInverse == null) ...[
                          const SizedBox(height: 16),
                          Text(
                            t.chTerminusTitre(e.resteM!.clamp(0, 1 << 20)),
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 8),
                          GrosBouton(
                            key: const Key('bouton-terminus'),
                            libelle: t.chTerminus,
                            sousTitre: t.chTerminusAide,
                            hauteur: 110,
                            taille: 24,
                            surAppuiLong: () => executer(context, () async {
                              await notif.terminus();
                              if (!context.mounted) return;
                              annoncer(context, t.chTerminusFait, enHaut: true);
                            }, enHaut: true),
                          ),
                        ],
                        const SizedBox(height: 12),
                        OutlinedButton(
                          key: const Key('bouton-fin-service'),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(hauteurMinBouton),
                            side: const BorderSide(color: Colors.white24, width: 2),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                          ),
                          onPressed: () => annoncer(context, t.chAppuiLong, enHaut: true),
                          onLongPress: () => executer(context, notif.terminer, enHaut: true),
                          child: Text(
                            t.chFinService,
                            style: const TextStyle(fontSize: 18, color: Colors.white70),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// RM-13 : juste après le terminus, la ligne du sens inverse en un appui.
class _PropositionInverse extends ConsumerWidget {
  const _PropositionInverse({required this.e});

  final EtatChauffeur e;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final notif = ref.read(serviceCourantProvider.notifier);
    final inverse = e.ligneInverse!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          t.chInverseTitre,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        GrosBouton(
          key: const Key('bouton-ligne-inverse'),
          libelle: inverse.resume.nom,
          icone: Icons.swap_horiz,
          hauteur: 100,
          taille: 24,
          surAppui: () =>
              executer(context, () => notif.changerLigne(inverse.resume.id), enHaut: true),
        ),
        TextButton(
          key: const Key('bouton-plus-tard'),
          style: TextButton.styleFrom(minimumSize: const Size.fromHeight(hauteurMinBouton)),
          onPressed: notif.ignorerLigneInverse,
          child: Text(t.chPlusTard, style: const TextStyle(fontSize: 18)),
        ),
      ],
    );
  }
}
