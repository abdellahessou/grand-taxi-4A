import 'package:flutter_test/flutter_test.dart';
import 'package:grand_taxi/client/reservation_courante.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_client.dart';
import '../support/doublures.dart';

/// Défaut n° 17 : la réponse HTTP arrive après l'événement temps réel plus récent. L'app doit
/// garder l'état le plus avancé, sinon l'écran reste sur « À bord » alors que la course est
/// terminée.
void main() {
  late AppClientSimulee app;

  /// Ce que répond GET /reservations/courante.
  late ReponseSimulee Function() courante;

  /// Événement poussé pendant que l'API prépare sa réponse : il arrive donc avant elle.
  void evenement(String etat) => app.prise.pousser('reservation', reservationApi(etat: etat));

  setUp(() {
    courante = () => ReponseSimulee(200, reservationApi(etat: 'A_BORD'));
    app = AppClientSimulee((r) {
      switch ((r.method, r.path)) {
        case ('GET', '/lignes'):
          return const ReponseSimulee(200, [ligneApi]);
        case ('GET', '/lignes/l-1'):
          return const ReponseSimulee(200, ligneApi);
        case ('GET', '/parametres/publics'):
          return const ReponseSimulee(200, {'corridor_m': 300});
        case ('GET', '/reservations/courante'):
          return courante();
        case ('PATCH', '/reservations/r-1/point-depose'):
          evenement('TERMINEE');
          return ReponseSimulee(200, reservationApi(etat: 'A_BORD'));
        default:
          return const ReponseSimulee(404);
      }
    });
  });

  Future<void> reconnecter(WidgetTester tester) async {
    app.prise.emettre('disconnect', 'transport close');
    await tester.pump();
    app.prise.emettre('connect');
    await tester.pumpAndSettle();
  }

  testWidgets('« Je descends ici » : réponse reçue après la fin de course', (tester) async {
    await app.demarrer(tester);
    expect(find.text('À bord du taxi n° 142'), findsOneWidget);
    await tester.tap(find.byKey(const Key('bouton-descendre')));
    await tester.pumpAndSettle();
    expect(app.api.nombre('/reservations/r-1/point-depose'), 1);
    expect(find.text('Vous êtes arrivé'), findsOneWidget);
    expect(find.text('À bord du taxi n° 142'), findsNothing);
  });

  testWidgets('relecture après reconnexion : réponse reçue après la fin de course', (tester) async {
    await app.demarrer(tester);
    courante = () {
      evenement('TERMINEE');
      return ReponseSimulee(200, reservationApi(etat: 'A_BORD'));
    };
    await reconnecter(tester);
    expect(find.text('Vous êtes arrivé'), findsOneWidget);
  });

  testWidgets('relecture après reconnexion : une réservation annulée ne revient pas', (
    tester,
  ) async {
    courante = () => ReponseSimulee(200, reservationApi(etat: 'ACCEPTEE'));
    await app.demarrer(tester);
    courante = () {
      evenement('ANNULEE');
      return ReponseSimulee(200, reservationApi(etat: 'ACCEPTEE'));
    };
    await reconnecter(tester);
    expect(app.container.read(reservationCouranteProvider).reservation, isNull);
    expect(find.byKey(const Key('titre-suivi')), findsNothing);
  });
}
