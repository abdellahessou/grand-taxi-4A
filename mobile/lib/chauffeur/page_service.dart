import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../auth/session.dart';
import '../carte/lignes_depot.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/ligne.dart';
import '../modeles/service_taxi.dart';
import 'chauffeur_depot.dart';
import 'service_courant.dart';
import 'widgets_chauffeur.dart';

/// Véhicules validés du chauffeur (D1 a).
final vehiculesProvider = FutureProvider.autoDispose<List<Vehicule>>(
  (ref) => ref.watch(chauffeurDepotProvider).vehicules(),
);

/// Écran 1 (maquette Chauffeur_1_Service) : EF-15, ligne et places libres au départ.
/// À faire à l'arrêt : c'est le seul écran avec plusieurs choix.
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
                    child: Text(
                      t.chServiceTitre,
                      style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w800),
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
                child: ListView(
                  children: [
                    if (vehicules.hasValue && liste.isEmpty)
                      Encart(child: Text(t.chAucunVehicule, style: const TextStyle(fontSize: 18))),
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
                      _Choix(
                        cle: Key('ligne-${l.resume.id}'),
                        libelle: l.resume.nom,
                        choisi: l.resume.id == _ligneId,
                        surAppui: () => setState(() => _ligneId = l.resume.id),
                      ),
                    _Titre(t.chPlacesDepart),
                    Text(
                      t.chDejaABord(capacite - places),
                      style: const TextStyle(color: Colors.white70, fontSize: 16),
                    ),
                    const SizedBox(height: 8),
                    Encart(
                      child: Row(
                        children: [
                          _BoutonPas(
                            cle: const Key('places-moins'),
                            icone: Icons.remove,
                            semantique: t.chMoins,
                            surAppui: places > 0
                                ? () => setState(() => _placesLibres = places - 1)
                                : null,
                          ),
                          Expanded(
                            child: Text(
                              '$places',
                              key: const Key('places-libres'),
                              textAlign: TextAlign.center,
                              style: const TextStyle(fontSize: 64, fontWeight: FontWeight.w800),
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

class _Titre extends StatelessWidget {
  const _Titre(this.texte);

  final String texte;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 16, bottom: 8),
    child: Text(
      texte,
      style: const TextStyle(
        color: Colors.white60,
        fontWeight: FontWeight.w700,
        letterSpacing: 1.2,
      ),
    ),
  );
}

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
    width: 88,
    height: 88,
    child: IconButton.filledTonal(
      key: cle,
      tooltip: semantique,
      iconSize: 40,
      onPressed: surAppui,
      icon: Icon(icone),
    ),
  );
}
