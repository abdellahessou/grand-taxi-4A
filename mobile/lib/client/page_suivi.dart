import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../carte/carte_lignes.dart';
import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/reservation.dart';
import '../position/service_position.dart';
import '../reseau/erreurs.dart';
import 'geometrie.dart';
import 'page_attente.dart';
import 'reservation_courante.dart';
import 'widgets.dart';

/// Écran 5 (maquette Client_5_Suivi) : Acceptée, En approche, À bord.
/// Le taxi est diffusé au client tant qu'il vient le chercher (salle de suivi, ACCEPTEE et
/// EN_APPROCHE) ; à bord, la carte montre la position du client lui-même (ENF-12 : flux GPS
/// coupé dès que l'écran se ferme).
class PageSuivi extends ConsumerWidget {
  const PageSuivi({super.key, this.tuiles = true});

  final bool tuiles;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final e = ref.watch(reservationCouranteProvider);
    final r = e.reservation;
    if (r == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    final client = ref.watch(positionClientProvider).value;
    final taxi = r.etat == EtatReservation.aBord ? null : e.taxi;
    // Fin à pied affichée au-delà de 30 m (en dessous, la descente est « à destination »).
    final destination = (r.marcheArriveeM ?? 0) > 30 ? r.destinationClient : null;

    return Scaffold(
      body: Column(
        children: [
          Expanded(
            child: CarteLignes(
              tuiles: tuiles,
              legende: false,
              ligneSeule: r.ligneNom,
              centre: r.priseEnCharge,
              zoom: 14.5,
              // RM-09 (6-C) : priseEnCharge et depose sont sur le tracé (montée, descente) ;
              // la fin à pied jusqu'à la destination choisie est en pointillé.
              traits: [
                if (destination != null)
                  Polyline(
                    points: [r.depose, destination],
                    strokeWidth: 4,
                    color: Colors.black87,
                    pattern: const StrokePattern.dotted(),
                  ),
              ],
              // Du dessous vers le dessus : le client, les points de la course, puis le taxi.
              marqueurs: [
                if (client != null)
                  marqueurClient(
                    client,
                    key: const Key('marqueur-client'),
                    surTige: const Distance()(client, r.priseEnCharge) < 150,
                  ),
                marqueurPoint(r.priseEnCharge, Couleurs.bleu, taille: 20),
                if (destination != null) marqueurPoint(r.depose, Colors.black87, taille: 14),
                marqueurDestination(destination ?? r.depose),
                if (taxi != null) marqueurTaxi(taxi.position, r.numeroTaxi),
              ],
            ),
          ),
          _Panneau(etat: e),
        ],
      ),
    );
  }
}

class _Panneau extends ConsumerWidget {
  const _Panneau({required this.etat});

  final EtatReservationCourante etat;

  String _titre(AppLocalizations t, Reservation r) {
    if (r.etat == EtatReservation.aBord) return t.suiviABord(r.numeroTaxi);
    if (etat.taxiAuPoint) return t.suiviAuPoint(r.numeroTaxi);
    final taxi = etat.taxi;
    if (taxi == null) return t.suiviArrive(r.numeroTaxi);
    final d = estimerArrivee(
      abscisseTaxiM: taxi.abscisseM,
      abscissePecM: r.abscissePecM,
      vitesseKmh: taxi.vitesseKmh,
    );
    if (d == null) return t.suiviAuPoint(r.numeroTaxi);
    return t.suiviArriveDans(r.numeroTaxi, (d.inSeconds / 60).ceil().clamp(1, 999));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context);
    final r = etat.reservation!;
    final aBord = r.etat == EtatReservation.aBord;
    return Material(
      elevation: 8,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                _titre(t, r),
                key: const Key('titre-suivi'),
                style: Theme.of(context).textTheme.titleLarge
                    ?.copyWith(fontWeight: FontWeight.w800),
              ),
              Text(t.suiviDetail(r.ligneNom, t.places(r.nbPlaces))),
              const SizedBox(height: 12),
              IdentificationTaxi(
                numero: r.numeroTaxi,
                immatriculation: r.immatriculation,
                auPoint: etat.taxiAuPoint && !aBord,
              ),
              const SizedBox(height: 12),
              FriseEtats(r.etat),
              const SizedBox(height: 12),
              if (aBord) PrixAPayer(r),
              if (etat.taxiEnDeviation)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    t.suiviDeviation,
                    key: const Key('bandeau-deviation'),
                    style: const TextStyle(
                      color: Couleurs.voyantAttente,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              if (etat.positionTaxiIndisponible && !aBord)
                Text(
                  t.suiviPositionIndisponible,
                  style: const TextStyle(color: Couleurs.voyantAttente),
                ),
              if (etat.taxiSansNouvelles && !aBord)
                Text(
                  t.suiviSansNouvelles,
                  style: const TextStyle(
                    color: Couleurs.voyantAttente,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              Text(
                aBord ? t.suiviConsigneABord : t.suiviConsigneApproche,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 12),
              if (aBord)
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    key: const Key('bouton-descendre'),
                    onPressed: () => descendreIci(context, ref),
                    child: Text(t.boutonDescendre),
                  ),
                )
              else if (r.etat.annulable)
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    key: const Key('bouton-annuler'),
                    onPressed: () => annulerAvecConfirmation(context, ref),
                    child: Text(t.boutonAnnulerReservation),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// EF-65 (6-D) : numéro du taxi et immatriculation en grand, de l'acceptation à la dépose. Quand
/// le taxi est au point de prise en charge, le bloc passe en couleur pleine et rappelle de
/// vérifier l'immatriculation : plusieurs grands taxis identiques peuvent attendre au même
/// endroit. La consigne est aussi écrite : la couleur seule ne suffit pas.
class IdentificationTaxi extends StatelessWidget {
  const IdentificationTaxi({
    super.key,
    required this.numero,
    required this.immatriculation,
    required this.auPoint,
  });

  final String numero;
  final String? immatriculation;
  final bool auPoint;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final texte = auPoint ? Colors.white : Couleurs.texteClair;
    return Container(
      key: const Key('identification-taxi'),
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: auPoint ? Couleurs.bleu : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Couleurs.bleu, width: 2),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (auPoint)
            Row(
              key: const Key('rappel-immatriculation'),
              children: [
                const Icon(Icons.visibility, color: Colors.white, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    t.suiviVerifier,
                    style: TextStyle(color: texte, fontWeight: FontWeight.w700),
                  ),
                ),
              ],
            ),
          // Une seule ligne, réduite si besoin (petit écran, grande police).
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Row(
              children: [
                Text(
                  t.taxiNumero(numero),
                  style: TextStyle(color: texte, fontSize: 20, fontWeight: FontWeight.w700),
                ),
                if (immatriculation != null) ...[
                  const SizedBox(width: 16),
                  Text(
                    immatriculation!,
                    key: const Key('immatriculation'),
                    style: TextStyle(
                      color: texte,
                      fontSize: 32,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// A5 / RM-17. Le chauffeur s'arrête à la demande du client ; ce bouton déplace le point de
/// dépose sur la position du taxi et la détection termine la course. En cas d'échec
/// (409 position du taxi non à jour, réseau), on propose « Réessayer » et on rappelle le
/// repli : le chauffeur peut confirmer la dépose avec son bouton DÉPOSÉ (EF-21, 5C).
Future<void> descendreIci(BuildContext context, WidgetRef ref) async {
  final t = AppLocalizations.of(context);
  final messager = ScaffoldMessenger.of(context);
  try {
    await ref.read(reservationCouranteProvider.notifier).descendreIci();
    messager.remplacer(SnackBar(content: Text(t.descenteEnregistree)));
  } catch (e) {
    if (!context.mounted) return;
    messager.remplacer(
      SnackBar(
        key: const Key('erreur-descente'),
        duration: const Duration(seconds: 10),
        content: Text('${ErreurApi.depuis(e).message}\n${t.descenteRappelChauffeur}'),
        action: SnackBarAction(label: t.reessayer, onPressed: () => descendreIci(context, ref)),
      ),
    );
  }
}
