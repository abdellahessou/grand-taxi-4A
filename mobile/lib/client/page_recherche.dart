import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../carte/carte_lignes.dart';
import '../carte/lignes_depot.dart';
import '../carte/marqueurs_ecartes.dart';
import '../carte/repeter_si_visible.dart';
import '../l10n/app_localizations.dart';
import '../modeles/ligne.dart';
import '../modeles/reservation.dart';
import '../position/service_position.dart';
import '../temps_reel/voyant_temps_reel.dart';
import 'client_depot.dart';
import 'fiche_taxi.dart';
import 'geometrie.dart';
import 'page_cherche.dart';
import 'parcours_recherche.dart';
import 'taxis_disponibles.dart';
import 'widgets.dart';

/// Écran 1 (maquette Client_1_Recherche) : départ GPS, destination, carte des lignes.
/// D1 : la destination se choisit parmi les arrêts (suggestions à la frappe) ou par un appui
/// long sur la carte, ramené sur le tracé le plus pertinent (geometrie.dart).
/// EF-84 : la carte montre aussi tous les taxis disponibles ; toucher un taxi ouvre sa fiche.
class PageRecherche extends ConsumerStatefulWidget {
  const PageRecherche({super.key, this.tuiles = true});

  final bool tuiles;

  @override
  ConsumerState<PageRecherche> createState() => _PageRechercheState();
}

class _PageRechercheState extends ConsumerState<PageRecherche> {
  final _champDestination = TextEditingController();

  /// Un seul pour toute la vie de l'écran : recréé à chaque affichage, il faisait perdre le
  /// focus et fermait les suggestions quand la position GPS arrivait pendant la saisie.
  final _focusDestination = FocusNode();

  /// Service du taxi touché sur la carte, null sans fiche ouverte.
  String? _taxiChoisi;

  @override
  void initState() {
    super.initState();
    final p = ref.read(parcoursRechercheProvider);
    if (p.destination != null) _champDestination.text = p.destination!.nom;
    if (p.depart == null) {
      Future.microtask(() => ref.read(parcoursRechercheProvider.notifier).localiser());
    }
  }

  @override
  void dispose() {
    _champDestination.dispose();
    _focusDestination.dispose();
    super.dispose();
  }

  void _ouvrirFiche(String serviceId) {
    FocusScope.of(context).unfocus();
    setState(() => _taxiChoisi = serviceId);
  }

  void _fermerFiche() => setState(() => _taxiChoisi = null);

  void _ouvrirCherche() {
    FocusScope.of(context).unfocus();
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const FeuilleChercheTaxi(),
    );
  }

  void _choisir(Lieu lieu) {
    _champDestination.text = lieu.nom;
    ref.read(parcoursRechercheProvider.notifier).choisirDestination(lieu);
    FocusScope.of(context).unfocus();
  }

  Future<void> _appuiLong(LatLng point) async {
    final t = AppLocalizations.of(context);
    final messager = ScaffoldMessenger.of(context);
    final lignes = ref.read(lignesProvider).value ?? const <LigneDetail>[];
    ParametresPublics parametres;
    try {
      parametres = await ref.read(parametresPublicsProvider.future);
    } catch (_) {
      // Sans A6 (réseau), les valeurs de la migration gardent l'appui utilisable.
      parametres = ParametresPublics.parDefaut;
    }
    final d = ramenerSurLigne(
      appui: point,
      depart: ref.read(parcoursRechercheProvider).depart,
      lignes: lignes,
      corridorM: parametres.corridorM,
      marcheMaxM: parametres.marcheMaxM,
    );
    if (!mounted) return;
    if (d == null) {
      messager.remplacer(SnackBar(content: Text(t.appuiTropLoin)));
      return;
    }
    final arret = arretLePlusProche(d.projection.point, lignes, maxM: 150);
    // RM-09 (6-C, D1) : le point touché, pas sa projection ; l'API calcule la descente sur la
    // ligne de chaque taxi et la marche qui reste.
    _choisir(
      Lieu(point, arret != null ? t.departPres(arret.nom) : t.pointSurLigne(d.ligne.resume.nom)),
    );
  }

  String _nomDepart(AppLocalizations t, EtatParcours p) {
    if (p.localisation) return t.departLocalisation;
    final e = p.erreurPosition;
    if (e != null) {
      return switch (e.raison) {
        RaisonSansPosition.serviceCoupe => t.positionServiceCoupe,
        RaisonSansPosition.permissionRefusee => t.positionPermissionRefusee,
        RaisonSansPosition.permissionRefuseeDefinitivement => t.positionPermissionDefinitive,
        RaisonSansPosition.delai => t.positionDelai,
      };
    }
    if (p.departArret != null) return t.departPres(p.departArret!.nom);
    return p.depart == null ? t.departLocalisation : t.departPosition;
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final p = ref.watch(parcoursRechercheProvider);
    final lignes = ref.watch(lignesProvider).value ?? const <LigneDetail>[];
    // Arrêts sans doublon (le même arrêt existe sur l'aller et le retour).
    final arrets = <String, Arret>{
      for (final l in lignes)
        for (final a in l.arrets) a.nom: a,
    };

    final taxis = ref.watch(taxisDisponiblesProvider);
    final choisi = taxis.where((x) => x.serviceId == _taxiChoisi).firstOrNull;
    // Couleur de la ligne : le même index que CarteLignes.
    Color couleur(String ligneId) =>
        couleurLigne(lignes.indexWhere((l) => l.resume.id == ligneId).clamp(0, lignes.length));

    final ecran = Scaffold(
      appBar: AppBar(
        title: Text(t.rechercheSurTitre, style: Theme.of(context).textTheme.labelLarge),
        actions: [
          const Padding(padding: EdgeInsets.only(right: 4), child: VoyantTempsReel()),
          IconButton(
            key: const Key('bouton-historique'),
            tooltip: t.boutonHistorique,
            icon: const Icon(Icons.history),
            onPressed: () => context.push('/historique'),
          ),
          // EF-55 (6-A) : la déconnexion passe dans le profil, faute de place dans la barre
          // sur un téléphone de 411 dp de large.
          IconButton(
            key: const Key('bouton-profil'),
            tooltip: t.profilTitre,
            icon: const Icon(Icons.person_outline),
            onPressed: () => context.push('/profil'),
          ),
        ],
      ),
      body: RepeterSiVisible(
        action: () => ref.read(taxisDisponiblesProvider.notifier).actualiser(ouvert: _taxiChoisi),
        child: Stack(
          children: [
            Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Text(
                      t.rechercheTitre,
                      style: Theme.of(context).textTheme.headlineMedium
                          ?.copyWith(fontWeight: FontWeight.w800),
                    ),
                  ),
                ),
                Card(
                  margin: const EdgeInsets.symmetric(horizontal: 16),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(t.champDepart, style: Theme.of(context).textTheme.labelMedium),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                _nomDepart(t, p),
                                key: const Key('depart'),
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ),
                            if (p.erreurPosition != null || (p.depart == null && !p.localisation))
                              TextButton(
                                onPressed: () =>
                                    ref.read(parcoursRechercheProvider.notifier).localiser(),
                                child: Text(t.reessayer),
                              ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Text(t.champDestination, style: Theme.of(context).textTheme.labelMedium),
                        const SizedBox(height: 4),
                        Autocomplete<Arret>(
                          textEditingController: _champDestination,
                          focusNode: _focusDestination,
                          displayStringForOption: (a) => a.nom,
                          optionsBuilder: (v) {
                            final q = v.text.trim().toLowerCase();
                            if (q.isEmpty) return const Iterable<Arret>.empty();
                            return arrets.values.where((a) => a.nom.toLowerCase().contains(q));
                          },
                          onSelected: (a) => _choisir(Lieu(a.position, a.nom)),
                          fieldViewBuilder: (context, controleur, focus, valider) => TextField(
                            key: const Key('champ-destination'),
                            controller: controleur,
                            focusNode: focus,
                            decoration: InputDecoration(hintText: t.destinationIndice),
                            onSubmitted: (_) => valider(),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Expanded(
                  child: CarteLignes(
                    tuiles: widget.tuiles,
                    surAppuiLong: _appuiLong,
                    marqueurs: [
                      if (p.depart != null)
                        marqueurClient(p.depart!, key: const Key('marqueur-depart')),
                      if (p.destination != null) marqueurDestination(p.destination!.point),
                    ],
                    couches: [
                      MarqueursEcartes(
                        taille: tailleMarqueurTaxi,
                        reserves: [if (p.depart != null) p.depart!],
                        marqueurs: [
                          // Un taxi complet n'est montré que si sa fiche est ouverte.
                          for (final x in taxis)
                            if (x.placesLibres > 0 || x.serviceId == _taxiChoisi)
                              marqueurTaxiDisponible(
                                taxi: x,
                                couleur: couleur(x.ligneId),
                                choisi: x.serviceId == _taxiChoisi,
                                surAppui: () => _ouvrirFiche(x.serviceId),
                              ),
                        ],
                      ),
                    ],
                  ),
                ),
                SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        FilledButton(
                          key: const Key('bouton-voir-taxis'),
                          onPressed: p.pretARechercher
                              ? () {
                                  ref.read(parcoursRechercheProvider.notifier).rechercher();
                                  context.push('/taxis');
                                }
                              : null,
                          child: Text(t.boutonVoirTaxis),
                        ),
                        const SizedBox(height: 8),
                        // EF-86 : rien n'est envoyé avant le texte et l'accord du client.
                        OutlinedButton.icon(
                          key: const Key('bouton-cherche'),
                          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                          onPressed: p.pretARechercher ? _ouvrirCherche : null,
                          icon: const Icon(Icons.hail),
                          label: Text(t.boutonCherche),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
            if (_taxiChoisi != null)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: FicheTaxi(
                  // Une fiche par taxi : le nombre de places et l'arrêt repartent à zéro.
                  key: ValueKey(_taxiChoisi),
                  taxi: choisi,
                  ligne: lignes.where((l) => l.resume.id == choisi?.ligneId).firstOrNull,
                  fermer: _fermerFiche,
                ),
              ),
          ],
        ),
      ),
    );
    // Le geste « retour » ferme d'abord la fiche.
    return PopScope(
      canPop: _taxiChoisi == null,
      onPopInvokedWithResult: (parti, _) {
        if (!parti) _fermerFiche();
      },
      child: ecran,
    );
  }
}
