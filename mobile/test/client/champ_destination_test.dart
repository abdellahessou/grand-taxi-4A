import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/app_client.dart';
import '../support/doublures.dart';

/// Champ destination de l'écran de recherche, quand le GPS répond en retard.
void main() {
  late AppClientSimulee app;

  setUp(() {
    app = AppClientSimulee(
      (r) => switch ((r.method, r.path)) {
        ('GET', '/lignes') => const ReponseSimulee(200, [ligneApi]),
        ('GET', '/lignes/l-1') => const ReponseSimulee(200, ligneApi),
        ('GET', '/parametres/publics') => const ReponseSimulee(200, {'corridor_m': 300}),
        _ => const ReponseSimulee(404),
      },
    );
  });

  testWidgets('position GPS reçue pendant la saisie : le champ garde le focus et ses suggestions', (
    tester,
  ) async {
    final gps = app.position.attente = Completer<void>();
    await app.demarrer(tester);
    expect(find.text('Localisation en cours…'), findsOneWidget);
    final champ = find.byKey(const Key('champ-destination'));
    await tester.enterText(champ, 'hay');
    await tester.pumpAndSettle();
    expect(find.text('Hay Riad'), findsOneWidget);

    gps.complete();
    await tester.pumpAndSettle();
    expect(find.text('Localisation en cours…'), findsNothing);
    expect(tester.widget<TextField>(champ).focusNode!.hasFocus, isTrue, reason: 'focus gardé');
    expect(find.text('Hay Riad'), findsOneWidget, reason: 'suggestions toujours ouvertes');

    await tester.tap(find.text('Hay Riad'));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(champ).controller!.text, 'Hay Riad');
  });
}
