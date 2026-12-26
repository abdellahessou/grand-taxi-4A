import 'dart:async';
import 'dart:math' as math;

import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../config/themes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/reservation.dart';
import '../reseau/erreurs.dart';

/// Petits composants des écrans client, dessinés à la main (aucune dépendance de plus).

/// Un message remplace le précédent au lieu d'attendre derrière lui (un message d'erreur
/// de 10 s retarderait sinon la confirmation suivante).
extension MessagesClient on ScaffoldMessengerState {
  void remplacer(SnackBar message) {
    clearSnackBars();
    showSnackBar(message);
  }
}

String libelleEtat(AppLocalizations t, EtatReservation e) => switch (e) {
  EtatReservation.demandee => t.etatDemandee,
  EtatReservation.acceptee => t.etatAcceptee,
  EtatReservation.enApproche => t.etatEnApproche,
  EtatReservation.aBord => t.etatABord,
  EtatReservation.terminee => t.etatTerminee,
  EtatReservation.refusee => t.etatRefusee,
  EtatReservation.annulee => t.etatAnnulee,
  EtatReservation.expiree => t.etatExpiree,
  EtatReservation.nonPresentee => t.etatNonPresentee,
};

/// Note « 4,6 » (virgule décimale française).
String noteFr(double note) => note.toStringAsFixed(1).replaceAll('.', ',');

/// Montant en dirhams : « 7 » ou « 8,50 » (virgule décimale française).
String dh(double montant) =>
    montant.toStringAsFixed(montant.truncateToDouble() == montant ? 0 : 2).replaceAll('.', ',');

/// RM-23 : prix à payer, à bord et à la fin. Le montant vient de l'API, l'app ne calcule rien ;
/// rien ne s'affiche s'il manque.
class PrixAPayer extends StatelessWidget {
  const PrixAPayer(this.reservation, {super.key});

  final Reservation reservation;

  @override
  Widget build(BuildContext context) {
    final montant = reservation.montantDuDh;
    if (montant == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Text(
        AppLocalizations.of(context).prixAPayer(dh(montant)),
        key: const Key('prix-a-payer'),
        style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
      ),
    );
  }
}

/// EF-62 : chargement en échec, avec le message et « Réessayer ».
class ErreurChargement extends StatelessWidget {
  const ErreurChargement({super.key, required this.erreur, required this.relancer});

  final Object erreur;
  final VoidCallback relancer;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(ErreurApi.depuis(erreur).message, textAlign: TextAlign.center),
          const SizedBox(height: 16),
          FilledButton(
            key: const Key('bouton-reessayer'),
            onPressed: relancer,
            child: Text(AppLocalizations.of(context).reessayer),
          ),
        ],
      ),
    ),
  );
}

/// Pastille d'état (« En approche », « Terminée »…).
class PastilleEtat extends StatelessWidget {
  const PastilleEtat(this.etat, {super.key});

  final EtatReservation etat;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final (fond, texte) = switch (etat) {
      EtatReservation.terminee => (const Color(0xFFE3F4E8), const Color(0xFF1E6B3A)),
      EtatReservation.refusee ||
      EtatReservation.annulee ||
      EtatReservation.expiree ||
      EtatReservation.nonPresentee => (const Color(0xFFFBE7E4), const Color(0xFF9B2C1F)),
      _ => (const Color(0xFFE3EAFC), Couleurs.bleu),
    };
    return DecoratedBox(
      decoration: BoxDecoration(color: fond, borderRadius: BorderRadius.circular(8)),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        child: Text(
          libelleEtat(t, etat),
          style: TextStyle(color: texte, fontWeight: FontWeight.w600),
        ),
      ),
    );
  }
}

/// D2 : anneau du compte à rebours de la demande (maquette 4). [echeance] en heure locale ;
/// [duree] fixe la proportion de l'anneau. À zéro, l'écran attend l'événement EXPIREE du
/// serveur, qui fait foi.
class AnneauCompteARebours extends StatefulWidget {
  const AnneauCompteARebours({
    super.key,
    required this.echeance,
    required this.duree,
    this.maintenant = DateTime.now,
  });

  final DateTime echeance;
  final Duration duree;
  final DateTime Function() maintenant;

  @override
  State<AnneauCompteARebours> createState() => _AnneauCompteAReboursState();
}

class _AnneauCompteAReboursState extends State<AnneauCompteARebours> {
  late final Timer _minuterie;

  @override
  void initState() {
    super.initState();
    _minuterie = Timer.periodic(const Duration(milliseconds: 250), (_) => setState(() {}));
  }

  @override
  void dispose() {
    _minuterie.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reste = widget.echeance.difference(widget.maintenant());
    final restantS = math.max(0, (reste.inMilliseconds / 1000).ceil());
    final totalMs = math.max(1, widget.duree.inMilliseconds);
    final fraction = (reste.inMilliseconds / totalMs).clamp(0.0, 1.0);
    return SizedBox.square(
      dimension: 190,
      child: CustomPaint(
        painter: _PeintreAnneau(fraction),
        child: Center(
          child: Text(
            AppLocalizations.of(context).attenteSecondes(restantS),
            key: const Key('compte-a-rebours'),
            style: Theme.of(context).textTheme.displayMedium?.copyWith(fontWeight: FontWeight.w800),
          ),
        ),
      ),
    );
  }
}

class _PeintreAnneau extends CustomPainter {
  _PeintreAnneau(this.fraction);

  final double fraction;

  @override
  void paint(Canvas canvas, Size size) {
    const epaisseur = 14.0;
    final rect = Offset.zero & size;
    final zone = rect.deflate(epaisseur / 2);
    final fond = Paint()
      ..color = const Color(0xFFE8E6DF)
      ..style = PaintingStyle.stroke
      ..strokeWidth = epaisseur;
    final avant = Paint()
      ..color = Couleurs.bleu
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = epaisseur;
    canvas.drawArc(zone, 0, 2 * math.pi, false, fond);
    canvas.drawArc(zone, -math.pi / 2, 2 * math.pi * fraction, false, avant);
  }

  @override
  bool shouldRepaint(_PeintreAnneau old) => old.fraction != fraction;
}

/// Frise des 5 états du parcours normal (maquette 5).
class FriseEtats extends StatelessWidget {
  const FriseEtats(this.etat, {super.key});

  final EtatReservation etat;

  static const _etapes = [
    EtatReservation.demandee,
    EtatReservation.acceptee,
    EtatReservation.enApproche,
    EtatReservation.aBord,
    EtatReservation.terminee,
  ];

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final rang = _etapes.indexOf(etat);
    return Row(
      children: [
        for (final (i, e) in _etapes.indexed)
          Expanded(
            child: Column(
              children: [
                Icon(
                  i <= rang ? Icons.circle : Icons.circle_outlined,
                  size: 20,
                  color: i <= rang ? Couleurs.bleu : Colors.black26,
                ),
                const SizedBox(height: 4),
                Text(
                  libelleEtat(t, e),
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: i == rang ? FontWeight.w700 : FontWeight.w400,
                    color: i == rang ? Couleurs.bleu : null,
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

/// Cinq étoiles (maquette 6). [note] 0 : aucune choisie.
class Etoiles extends StatelessWidget {
  const Etoiles({super.key, required this.note, this.surChoix});

  final int note;
  final ValueChanged<int>? surChoix;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        for (var n = 1; n <= 5; n++)
          Padding(
            padding: const EdgeInsets.all(4),
            child: Semantics(
              label: t.finEtoile(n),
              button: surChoix != null,
              child: InkWell(
                key: Key('etoile-$n'),
                borderRadius: BorderRadius.circular(12),
                onTap: surChoix == null ? null : () => surChoix!(n),
                child: Ink(
                  width: 52,
                  height: 52,
                  decoration: BoxDecoration(
                    color: n <= note ? const Color(0xFFFDF0DC) : const Color(0xFFF1F0EC),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    n <= note ? Icons.star_rounded : Icons.star_outline_rounded,
                    size: 32,
                    color: n <= note ? const Color(0xFFE39B1F) : Colors.black38,
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// Cercle coloré pour un point (prise en charge, descente).
Marker marqueurPoint(LatLng p, Color couleur, {double taille = 18}) => Marker(
  point: p,
  width: taille,
  height: taille,
  child: DecoratedBox(
    decoration: BoxDecoration(
      color: couleur,
      shape: BoxShape.circle,
      border: Border.all(color: Colors.white, width: 3),
      boxShadow: const [BoxShadow(blurRadius: 4, color: Colors.black26)],
    ),
  ),
);

/// Position du client : rond bleu à bord blanc, avec une silhouette. [surTige] pose le rond
/// au-dessus d'une petite tige dont la pointe est la vraie position : le point de prise en
/// charge, presque au même endroit, reste visible en dessous.
Marker marqueurClient(LatLng p, {required Key key, bool surTige = false}) {
  const taille = 32.0;
  const tige = 14.0;
  const rond = SizedBox.square(
    dimension: taille,
    child: DecoratedBox(
      decoration: BoxDecoration(
        color: Couleurs.bleu,
        shape: BoxShape.circle,
        border: Border.fromBorderSide(BorderSide(color: Colors.white, width: 3)),
        boxShadow: [BoxShadow(blurRadius: 4, color: Colors.black26)],
      ),
      child: Icon(Icons.person, size: 20, color: Colors.white),
    ),
  );
  return Marker(
    key: key,
    point: p,
    width: taille,
    height: surTige ? taille + tige : taille,
    alignment: surTige ? Alignment.topCenter : Alignment.center,
    child: Builder(
      builder: (context) => Semantics(
        container: true,
        excludeSemantics: true,
        label: AppLocalizations.of(context).votrePosition,
        child: surTige
            ? const Column(
                children: [
                  rond,
                  SizedBox(
                    width: 4,
                    height: tige,
                    child: ColoredBox(color: Couleurs.bleu),
                  ),
                ],
              )
            : rond,
      ),
    ),
  );
}

/// Étiquette noire du taxi : icône jaune et numéro (maquette 5). Le numéro sert à reconnaître
/// le taxi : s'il est très long, l'étiquette rétrécit au lieu de le couper.
Marker marqueurTaxi(LatLng p, String numero) => Marker(
  key: const Key('marqueur-taxi'),
  point: p,
  width: 160,
  height: 32,
  child: Builder(
    builder: (context) => Semantics(
      container: true,
      excludeSemantics: true,
      label: AppLocalizations.of(context).taxiNumero(numero),
      child: Center(
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: Colors.black87,
              borderRadius: BorderRadius.circular(6),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.local_taxi, size: 18, color: Color(0xFFFFC21A)),
                  const SizedBox(width: 4),
                  Text(
                    numero,
                    maxLines: 1,
                    softWrap: false,
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  ),
);

/// Drapeau de la destination.
Marker marqueurDestination(LatLng p) => Marker(
  key: const Key('marqueur-destination'),
  point: p,
  width: 36,
  height: 36,
  alignment: Alignment.topCenter,
  child: const Icon(Icons.flag_rounded, size: 34, color: Colors.black87),
);
