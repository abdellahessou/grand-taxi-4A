import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../auth/session.dart';
import '../carte/lignes_depot.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/ligne.dart';
import '../modeles/service_taxi.dart';
import '../position/service_position.dart';
import 'carte_chauffeur.dart';
import 'chauffeur_depot.dart';
import 'service_courant.dart';
import 'widgets_chauffeur.dart';

/// Véhicules validés du chauffeur (D1 a).
final vehiculesProvider = FutureProvider.autoDispose<List<Vehicule>>(
  (ref) => ref.watch(chauffeurDepotProvider).vehicules(),
);

/// Écran 1 (maquette Chauffeur_1_Service) : EF-15, ligne et places libres au départ.
/// À faire à l'arrêt : c'est le seul écran avec plusieurs choix.
/// EF-85 : dès que la ligne est choisie, une carte montre son tracé, ses arrêts et la position du
/// taxi. Cette position reste sur le téléphone : l'envoi commence avec le service.
class PageService extends ConsumerStatefulWidget {
  const PageService({super.key});

  @override
  ConsumerState<PageService> createState() => _PageServiceState();
}

class _PageServiceState extends ConsumerState<PageService> {
  String? _ligneId;
  String? _vehiculeId;
  int? _placesLibres;
  bool _envoi = false;
  final _cleChoix = GlobalKey();

  void _choisirLigne(String id) {
    setState(() => _ligneId = id);
    // La carte s'ouvre juste sous la ligne choisie, et la page défile pour montrer les deux.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final choix = _cleChoix.currentContext;
      if (choix == null || !choix.mounted) return;
      Scrollable.ensureVisible(choix, duration: const Duration(milliseconds: 300));
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final lignes = ref.watch(lignesProvider);
    final vehicules = ref.watch(vehiculesProvider);
    final liste = vehicules.value ?? const <Vehicule>[];
    // D1 a : avec un seul véhicule, l'app le choisit seule.
    final vehicule = liste.length == 1
        ? liste.first
        : liste.where((v) => v.id == _vehiculeId).firstOrNull;
    final capacite = vehicule?.capacite ?? 6;
    final places = (_placesLibres ?? capacite).clamp(0, capacite);
    final pret = vehicule != null && _ligneId != null && !_envoi;

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    // Toujours sur une ligne : la place gagnée va à la carte.
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(
                        t.chServiceTitre,
                        style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w800),
                      ),
                    ),
                  ),
                  // EF-56 / EF-57 (6-A), D8 a : profil et historique depuis cet écran
                  // seulement, c'est-à-dire hors service.
                  IconButton(
                    key: const Key('bouton-profil'),
                    tooltip: t.profilTitre,
                    iconSize: 32,
                    icon: const Icon(Icons.person_outline),
                    onPressed: () => context.push('/profil'),
                  ),
                  IconButton(
                    key: const Key('bouton-deconnexion'),
                    tooltip: t.boutonDeconnexion,
                    icon: const Icon(Icons.logout),
                    onPressed: () => ref.read(sessionProvider.notifier).deconnecter(),
                  ),
                ],
              ),
              Text(t.chServiceSousTitre, style: const TextStyle(color: Colors.white70)),
              const SizedBox(height: 16),
              Expanded(
                child: LayoutBuilder(
                  builder: (context, zone) => SingleChildScrollView(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (vehicules.hasValue && liste.isEmpty)
                          Encart(
                            child: Text(t.chAucunVehicule, style: const TextStyle(fontSize: 18)),
                          ),
                        if (liste.length > 1) ...[
                          _Titre(t.chMonVehicule),
                          for (final v in liste)
                            _Choix(
                              cle: Key('vehicule-${v.id}'),
                              libelle: t.chVehicule(v.numeroTaxi, v.immatriculation),
                              choisi: v.id == _vehiculeId,
                              surAppui: () => setState(() => _vehiculeId = v.id),
                            ),
                        ],
                        _Titre(t.chMaLigne),
                        if (lignes.isLoading) const Center(child: CircularProgressIndicator()),
                        for (final LigneDetail l in lignes.value ?? const [])
                          Column(
                            key: l.resume.id == _ligneId ? _cleChoix : null,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              _Choix(
                                cle: Key('ligne-${l.resume.id}'),
                                libelle: l.resume.nom,
                                choisi: l.resume.id == _ligneId,
                                surAppui: () => _choisirLigne(l.resume.id),
                              ),
                              if (l.resume.id == _ligneId)
                                Padding(
                                  padding: const EdgeInsets.only(bottom: 10),
                                  child: _ApercuLigne(
                                    ligne: l,
                                    // La ligne et sa carte tiennent ensemble dans la partie visible.
                                    hauteur: (zone.maxHeight - hauteurMinBouton - 20).clamp(
                                      120,
                                      210,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              // Hors de la partie qui défile : le compteur reste visible, carte ouverte ou non.
              Encart(
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(t.chPlacesDepart, style: _styleTitre),
                          const SizedBox(height: 4),
                          Text(
                            t.chDejaABord(capacite - places),
                            style: const TextStyle(color: Colors.white70, fontSize: 15),
                          ),
                        ],
                      ),
                    ),
                    _BoutonPas(
                      cle: const Key('places-moins'),
                      icone: Icons.remove,
                      semantique: t.chMoins,
                      surAppui: places > 0
                          ? () => setState(() => _placesLibres = places - 1)
                          : null,
                    ),
                    SizedBox(
                      width: 56,
                      child: Text(
                        '$places',
                        key: const Key('places-libres'),
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 52,
                          fontWeight: FontWeight.w800,
                          height: 1,
                        ),
                      ),
                    ),
                    _BoutonPas(
                      cle: const Key('places-plus'),
                      icone: Icons.add,
                      semantique: t.chPlus,
                      surAppui: places < capacite
                          ? () => setState(() => _placesLibres = places + 1)
                          : null,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              GrosBouton(
                key: const Key('bouton-demarrer'),
                libelle: t.chBoutonDemarrer,
                surAppui: pret
                    ? () async {
                        setState(() => _envoi = true);
                        await executer(
                          context,
                          () => ref
                              .read(serviceCourantProvider.notifier)
                              .demarrer(
                                vehiculeId: vehicule.id,
                                ligneId: _ligneId!,
                                placesLibres: places,
                              ),
                        );
                        if (mounted) setState(() => _envoi = false);
                      }
                    : null,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Carte de la ligne choisie, avant le départ.
class _ApercuLigne extends ConsumerWidget {
  const _ApercuLigne({required this.ligne, required this.hauteur});

  final LigneDetail ligne;
  final double hauteur;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final position = ref.watch(positionAvantServiceProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          key: const Key('carte-ligne'),
          height: hauteur,
          child: CarteChauffeur(ligne: ligne, position: position.value, apercu: true),
        ),
        if (position.hasError)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              AppLocalizations.of(context).chCarteSansPosition,
              style: const TextStyle(color: Color(0xFFF2B84B), fontSize: 16),
            ),
          ),
      ],
    );
  }
}

class _Titre extends StatelessWidget {
  const _Titre(this.texte);

  final String texte;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 16, bottom: 8),
    child: Text(texte, style: _styleTitre),
  );
}

const _styleTitre = TextStyle(
  color: Colors.white60,
  fontWeight: FontWeight.w700,
  letterSpacing: 1.2,
);

class _Choix extends StatelessWidget {
  const _Choix({
    required this.cle,
    required this.libelle,
    required this.choisi,
    required this.surAppui,
  });

  final Key cle;
  final String libelle;
  final bool choisi;
  final VoidCallback surAppui;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Material(
      color: Couleurs.surfaceSombre,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(
          color: choisi ? Couleurs.accentSombre : Colors.white12,
          width: choisi ? 3 : 1,
        ),
      ),
      child: InkWell(
        key: cle,
        borderRadius: BorderRadius.circular(16),
        onTap: surAppui,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: hauteurMinBouton),
          child: Align(
            alignment: Alignment.centerLeft,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Text(
                libelle,
                style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class _BoutonPas extends StatelessWidget {
  const _BoutonPas({
    required this.cle,
    required this.icone,
    required this.semantique,
    required this.surAppui,
  });

  final Key cle;
  final IconData icone;
  final String semantique;
  final VoidCallback? surAppui;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: 72,
    height: 72,
    child: IconButton.filledTonal(
      key: cle,
      tooltip: semantique,
      iconSize: 40,
      onPressed: surAppui,
      icon: Icon(icone),
    ),
  );
}
