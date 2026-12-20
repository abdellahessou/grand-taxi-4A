import 'dart:async';

import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../app/app.dart' show tuilesActiveesProvider;
import '../carte/carte_lignes.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import 'chauffeur_depot.dart';
import 'service_courant.dart';
import 'widgets_chauffeur.dart';

const _distance = Distance();

/// Écran 4 (maquette Chauffeur_4_PriseEnCharge) : le client accepté le plus proche le long
/// de la ligne. EF-19 (carte), EF-20 (À BORD), EF-22 (ABSENT après l'attente, RM-07) et
/// abandon de la course : appui long, visible seulement à l'arrêt ; l'API garde de toute
/// façon sa propre garde de vitesse (D10d).
class PagePriseEnCharge extends ConsumerStatefulWidget {
  const PagePriseEnCharge({super.key});

  @override
  ConsumerState<PagePriseEnCharge> createState() => _PagePriseEnChargeState();
}

class _PagePriseEnChargeState extends ConsumerState<PagePriseEnCharge> {
  Timer? _minuterie;
  bool _envoi = false;

  @override
  void initState() {
    super.initState();
    // Décompte d'ABSENT à la seconde.
    _minuterie = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));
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
    final tuiles = ref.watch(tuilesActiveesProvider);
    final r = e.aPrendre.firstOrNull;
    final s = e.service;
    if (r == null || s == null) return const Scaffold();
    final taxi = e.fix?.position;
    final metres = taxi == null
        ? null
        : _distance.as(LengthUnit.Meter, taxi, r.priseEnCharge).round();
    final lieu = arretProche(e.ligne, r.abscissePecM) ?? '';
    final possibleLe = e.absentPossibleLe[r.id];
    final reste = possibleLe?.difference(ServiceCourantNotifier.maintenant());
    final String sousTitreAbsent;
    if (possibleLe == null) {
      sousTitreAbsent = t.chAbsentApresAttente;
    } else if (reste!.isNegative || reste == Duration.zero) {
      sousTitreAbsent = t.chAbsentPossible;
    } else {
      final sec = (reste.inMilliseconds / 1000).ceil();
      sousTitreAbsent = t.chAbsentDans('${sec ~/ 60}:${(sec % 60).toString().padLeft(2, '0')}');
    }

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const BandeauHorsLigne(),
              Encart(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      metres == null ? lieu : t.chClientA(metres),
                      key: const Key('client-distance'),
                      style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w800),
                    ),
                    // Option B (6-A) : le prénom, pour appeler le client à l'arrêt.
                    if (r.prenomClient != null)
                      Text(
                        t.chClientPrenom(r.prenomClient!),
                        key: const Key('client-prenom'),
                        style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
                      ),
                    Text(
                      t.chPecDetail(lieu, r.nbPlaces),
                      style: const TextStyle(color: Colors.white70, fontSize: 17),
                    ),
                    Text(
                      t.chPecCompteurs(s.placesOccupees, s.placesReservees, s.placesLibres),
                      style: const TextStyle(color: Colors.white70, fontSize: 17),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Expanded(
                flex: 2,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: CarteLignes(
                    tuiles: tuiles,
                    legende: false,
                    ligneSeule: e.ligne?.resume.nom,
                    centre: r.priseEnCharge,
                    zoom: 16,
                    marqueurs: [
                      Marker(
                        point: r.priseEnCharge,
                        width: 44,
                        height: 44,
                        child: Tooltip(
                          message: t.chPointClient,
                          child: const Icon(
                            Icons.person_pin_circle,
                            size: 44,
                            color: Couleurs.vert,
                          ),
                        ),
                      ),
                      if (taxi != null)
                        Marker(
                          point: taxi,
                          width: 36,
                          height: 36,
                          child: Tooltip(
                            message: t.chPointTaxi,
                            child: const Icon(Icons.local_taxi, size: 36, color: Color(0xFFF2B84B)),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Expanded(
                flex: 2,
                child: GrosBouton(
                  key: const Key('bouton-a-bord'),
                  libelle: t.chABord,
                  icone: Icons.check,
                  taille: 40,
                  hauteur: double.infinity,
                  surAppui: _envoi ? null : () => _agir(r.id, ActionChauffeur.priseEnCharge),
                ),
              ),
              const SizedBox(height: 12),
              GrosBouton(
                key: const Key('bouton-absent'),
                libelle: t.chAbsent,
                sousTitre: sousTitreAbsent,
                style: StyleGrosBouton.gris,
                taille: 26,
                // L'API garde la décision (409 « possible dans N s ») : le bouton reste
                // utilisable, l'écran affiche sa réponse.
                surAppui: _envoi || possibleLe == null
                    ? null
                    : () => _agir(r.id, ActionChauffeur.absent),
              ),
              if (!e.enMouvement) ...[
                const SizedBox(height: 12),
                OutlinedButton(
                  key: const Key('bouton-abandonner'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(hauteurMinBouton),
                    side: const BorderSide(color: Color(0xFFE57373), width: 2),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                  ),
                  onPressed: () => ScaffoldMessenger.of(context)
                    ..clearSnackBars()
                    ..showSnackBar(SnackBar(content: Text(t.chAppuiLong))),
                  onLongPress: _envoi ? null : () => _agir(r.id, ActionChauffeur.abandonner),
                  child: Text(
                    t.chAbandonner,
                    style: const TextStyle(fontSize: 18, color: Color(0xFFE57373)),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
