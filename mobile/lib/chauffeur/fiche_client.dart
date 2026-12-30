import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';

import '../carte/distance.dart';
import '../carte/marqueurs_ecartes.dart';
import '../l10n/app_localizations.dart';
import '../modeles/proposition.dart';
import 'clients_attente.dart';
import 'service_courant.dart';
import 'widgets_chauffeur.dart';

/// Zone de toucher d'un client en attente : au moins 56 px demandés, 64 px donnés, car le
/// chauffeur le touche dans un véhicule qui bouge.
const tailleMarqueurClient = 64.0;

const _bleu = Color(0xFF8AB4FF);
const _bleuFonce = Color(0xFF14213D);

/// EF-87 : client en attente, posé sur le tracé, avec son nombre de places.
MarqueurTactile marqueurClientEnAttente({
  required ClientEnAttente client,
  required bool choisi,
  required VoidCallback surAppui,
}) => _marqueur(
  cle: Key('client-${client.attenteId}'),
  point: client.pointMontee,
  nbPlaces: client.nbPlaces,
  distanceM: client.distanceM,
  choisi: choisi,
  surAppui: surAppui,
);

/// Client à qui la proposition est envoyée : l'API ne le liste plus parmi ceux qui attendent.
MarqueurTactile marqueurProposition(PropositionChauffeur p, {required int distanceM}) => _marqueur(
  cle: const Key('client-propose'),
  point: p.pointMontee,
  nbPlaces: p.nbPlaces,
  distanceM: distanceM,
  choisi: true,
  surAppui: null,
);

MarqueurTactile _marqueur({
  required Key cle,
  required LatLng point,
  required int nbPlaces,
  required int distanceM,
  required bool choisi,
  required VoidCallback? surAppui,
}) => MarqueurTactile(
  cle: cle,
  point: point,
  couleur: _bleuFonce,
  enfant: Builder(
    builder: (context) => Semantics(
      container: true,
      button: surAppui != null,
      selected: choisi,
      excludeSemantics: true,
      label: AppLocalizations.of(context).chClientCarte(nbPlaces, distanceM),
      onTap: surAppui,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: surAppui,
        child: Center(
          child: Container(
            width: choisi ? 60 : 50,
            height: choisi ? 60 : 50,
            decoration: BoxDecoration(
              color: choisi ? const Color(0xFFF2B84B) : _bleu,
              shape: BoxShape.circle,
              border: Border.all(color: _bleuFonce, width: 3),
              boxShadow: const [BoxShadow(blurRadius: 4, color: Colors.black45)],
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const Icon(Icons.person, size: 20, color: _bleuFonce),
                Text(
                  '$nbPlaces',
                  textScaler: TextScaler.noScaling,
                  style: const TextStyle(
                    fontSize: 22,
                    height: 1,
                    fontWeight: FontWeight.w900,
                    color: _bleuFonce,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  ),
);

/// Fiche en bas de l'écran « En route » : la proposition en cours, sinon le client choisi (ou le
/// plus proche) avec PROPOSER. Un geste par action, rien à saisir (ENF-09).
class FicheClient extends ConsumerWidget {
  const FicheClient({super.key, required this.connecte});

  final bool connecte;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final etat = ref.watch(clientsAttenteProvider);
    final p = etat.proposition;
    final c = etat.affiche;
    if (p == null && c == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Encart(
        key: const Key('fiche-client'),
        child: p != null
            ? _EnAttente(key: ValueKey(p.id), proposition: p, fin: etat.echeance!)
            : _Client(
                key: ValueKey(c!.attenteId),
                client: c,
                plusieurs: etat.clients.length > 1,
                connecte: connecte,
              ),
      ),
    );
  }
}

/// Titre de la fiche, toujours sur une ligne : la fiche garde sa hauteur et les boutons leur place.
class _Titre extends StatelessWidget {
  const _Titre(this.texte, this.cle);

  final String texte;
  final Key cle;

  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: Alignment.centerLeft,
    child: Text(
      texte,
      key: cle,
      style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
    ),
  );
}

const _styleDetail = TextStyle(color: Colors.white70, fontSize: 16);

class _Client extends ConsumerStatefulWidget {
  const _Client({super.key, required this.client, required this.plusieurs, required this.connecte});

  final ClientEnAttente client;
  final bool plusieurs;
  final bool connecte;

  @override
  ConsumerState<_Client> createState() => _ClientState();
}

class _ClientState extends ConsumerState<_Client> {
  bool _envoi = false;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final c = widget.client;
    final notif = ref.read(clientsAttenteProvider.notifier);
    final ligne = ref.watch(serviceCourantProvider.select((e) => e.ligne));
    final montee = arretProche(ligne, c.abscisseMonteeM) ?? '';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Titre(
          t.chClientTitre(c.nbPlaces, distanceLisible(c.distanceM)),
          const Key('client-titre'),
        ),
        Text(
          t.chClientTrajet(montee, c.arretDescente ?? ''),
          key: const Key('client-trajet'),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: _styleDetail,
        ),
        if (c.bloqueStation)
          Text(
            t.chClientStation,
            key: const Key('client-raison'),
            style: const TextStyle(
              color: Color(0xFFF2B84B),
              fontSize: 16,
              fontWeight: FontWeight.w700,
            ),
          ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              flex: 3,
              child: GrosBouton(
                key: const Key('bouton-proposer'),
                libelle: t.chProposer,
                taille: 24,
                surAppui: c.bloqueStation || !widget.connecte || _envoi
                    ? null
                    : () async {
                        setState(() => _envoi = true);
                        await executer(context, () => notif.proposer(c.attenteId), enHaut: true);
                        if (mounted) setState(() => _envoi = false);
                      },
              ),
            ),
            if (widget.plusieurs) ...[
              const SizedBox(width: 8),
              Expanded(
                flex: 2,
                child: GrosBouton(
                  key: const Key('bouton-suivant'),
                  libelle: t.chSuivant,
                  style: StyleGrosBouton.gris,
                  taille: 18,
                  surAppui: _envoi ? null : notif.suivant,
                ),
              ),
            ],
          ],
        ),
      ],
    );
  }
}

/// Proposition envoyée : temps qui reste au client et bouton pour la retirer.
class _EnAttente extends ConsumerStatefulWidget {
  const _EnAttente({super.key, required this.proposition, required this.fin});

  final PropositionChauffeur proposition;
  final DateTime fin;

  @override
  ConsumerState<_EnAttente> createState() => _EnAttenteState();
}

class _EnAttenteState extends ConsumerState<_EnAttente> {
  late final Timer _minuterie;

  @override
  void initState() {
    super.initState();
    _minuterie = Timer.periodic(const Duration(milliseconds: 500), (_) => setState(() {}));
  }

  @override
  void dispose() {
    _minuterie.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context);
    final p = widget.proposition;
    final ligne = ref.watch(serviceCourantProvider.select((e) => e.ligne));
    final reste = widget.fin.difference(ServiceCourantNotifier.maintenant());
    final resteS = reste.isNegative ? 0 : (reste.inMilliseconds / 1000).ceil();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Titre(t.chPropositionAttente(p.nbPlaces, resteS), const Key('proposition-attente')),
        Text(
          t.chClientTrajet(arretProche(ligne, p.abscisseMonteeM) ?? '', p.arretDescente ?? ''),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: _styleDetail,
        ),
        const SizedBox(height: 8),
        GrosBouton(
          key: const Key('bouton-retirer'),
          libelle: t.chPropositionRetirer,
          style: StyleGrosBouton.gris,
          taille: 22,
          surAppui: () =>
              executer(context, ref.read(clientsAttenteProvider.notifier).retirer, enHaut: true),
        ),
      ],
    );
  }
}
