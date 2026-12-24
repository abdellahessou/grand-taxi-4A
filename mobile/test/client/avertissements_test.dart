import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/client/reservation_courante.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_client.dart';
import '../support/doublures.dart';

/// Défaut n° 12 : avertissements d'un taxi perdu quand l'app se reconnecte ou se rouvre.
/// Les heures comparées viennent toutes du serveur ([recuLe]) : l'horloge du téléphone ne
/// compte pas.
void main() {
  const a20s = 'Position du taxi momentanément indisponible.';
  const a60s =
      'Aucune nouvelle du taxi depuis 1 minute. '
      'Sans position, la réservation sera annulée automatiquement.';
  final perdue = DateTime.utc(2026, 12, 24, 10);

  late AppClientSimulee app;
  Map<String, Object?>? courante;

  setUp(() {
    courante = reservationApi(etat: 'ACCEPTEE');
    app = AppClientSimulee(
      (r) => switch ((r.method, r.path)) {
        ('GET', '/lignes') => const ReponseSimulee(200, [ligneApi]),
        ('GET', '/lignes/l-1') => const ReponseSimulee(200, ligneApi),
        ('GET', '/parametres/publics') => const ReponseSimulee(200, {'corridor_m': 300}),
        ('GET', '/reservations/courante') => ReponseSimulee(200, courante),
        _ => const ReponseSimulee(404),
      },
    );
  });
  tearDown(() => ReservationCouranteNotifier.maintenant = DateTime.now);

  void verifier({required bool vingt, required bool soixante}) {
    expect(find.text(a20s), vingt ? findsOneWidget : findsNothing, reason: 'message de 20 s');
    expect(find.text(a60s), soixante ? findsOneWidget : findsNothing, reason: 'message de 60 s');
  }

  /// Position reçue par le serveur [apresS] secondes après la dernière position connue.
  Map<String, Object?> position({int apresS = 0, bool aJour = true}) => {
    'serviceId': 's-1',
    'lat': 33.995,
    'lon': -6.85,
    'vitesse': 30,
    'abscisse': 500,
    'recuLe': perdue.add(Duration(seconds: apresS)).millisecondsSinceEpoch,
    'etatPosition': aJour ? 'ok' : 'non_a_jour',
  };
  Map<String, Object?> avertissement(int depuisS, {int apresS = 0}) => {
    'serviceId': 's-1',
    'depuisS': depuisS,
    'recuLe': perdue.add(Duration(seconds: apresS)).millisecondsSinceEpoch,
  };

  Future<void> pousser(WidgetTester tester, String nom, Map<String, Object?> donnees) async {
    app.prise.pousser(nom, donnees);
    await tester.pumpAndSettle();
  }

  Future<void> taxiPerdu(WidgetTester tester) async {
    await app.demarrer(tester);
    await pousser(tester, 'taxi:position', position());
    await pousser(tester, 'taxi:non-a-jour', avertissement(20));
    await pousser(tester, 'taxi:position-indisponible', avertissement(60));
    verifier(vingt: true, soixante: true);
  }

  Future<void> couperPuisReconnecter(WidgetTester tester) async {
    app.prise.emettre('disconnect', 'transport close');
    await tester.pump();
    app.prise.emettre('connect');
    await tester.pumpAndSettle();
  }

  for (final (nom, decalage) in [
    ('à l’heure', Duration.zero),
    ('en avance de 5 min', const Duration(minutes: 5)),
    ('en retard de 5 min', const Duration(minutes: -5)),
  ]) {
    testWidgets('reconnexion, téléphone $nom : l’ancienne position n’efface rien', (tester) async {
      ReservationCouranteNotifier.maintenant = () => perdue.add(decalage);
      await taxiPerdu(tester);
      await couperPuisReconnecter(tester);
      await pousser(tester, 'taxi:position', position(aJour: false));
      verifier(vingt: true, soixante: true);
      await pousser(tester, 'taxi:position-indisponible', avertissement(70));
      verifier(vingt: true, soixante: true);

      // Le taxi revient : une position vraiment nouvelle efface les deux messages.
      await pousser(tester, 'taxi:position', position(apresS: 75));
      verifier(vingt: false, soixante: false);
    });
  }

  testWidgets('même position renvoyée sans jugement du serveur : l’heure suffit', (tester) async {
    await taxiPerdu(tester);
    await pousser(tester, 'taxi:position', position()..remove('etatPosition'));
    verifier(vingt: true, soixante: true);
  });

  testWidgets('position manquée puis taxi reperdu : seul le message de 20 s reste', (tester) async {
    await taxiPerdu(tester);
    await couperPuisReconnecter(tester);
    // Pendant la coupure, le taxi a envoyé une position à + 70 s, vieille de 25 s maintenant.
    await pousser(tester, 'taxi:position', position(apresS: 70, aJour: false));
    verifier(vingt: true, soixante: true);
    await pousser(tester, 'taxi:non-a-jour', avertissement(25, apresS: 70));
    verifier(vingt: true, soixante: false);
  });

  testWidgets('avertissement périmé, arrivé après une position fraîche : ignoré', (tester) async {
    await app.demarrer(tester);
    await pousser(tester, 'taxi:position', position(apresS: 62));
    await pousser(tester, 'taxi:position-indisponible', avertissement(61));
    verifier(vingt: false, soixante: false);
  });

  testWidgets('app rouverte après 60 s : événements reçus avant la réservation', (tester) async {
    // Le serveur renvoie la position et l'avertissement dès la connexion, avant la réponse de
    // GET /reservations/courante.
    final reservation = courante;
    courante = null;
    await app.demarrer(tester);
    app.prise.pousser('taxi:position', position(aJour: false));
    app.prise.pousser('taxi:position-indisponible', avertissement(70));
    courante = reservation;
    app.prise.emettre('disconnect', 'transport close');
    await tester.pump();
    app.prise.emettre('connect');
    await tester.pumpAndSettle();
    verifier(vingt: true, soixante: true);
    expect(find.byKey(const Key('marqueur-taxi')), findsOneWidget, reason: 'dernière position');

    await pousser(tester, 'taxi:position', position(apresS: 75));
    verifier(vingt: false, soixante: false);
  });
}
