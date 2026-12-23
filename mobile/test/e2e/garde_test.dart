import 'package:flutter_test/flutter_test.dart';

import '../../integration_test/support/garde.dart';

void main() {
  const api = 'http://10.0.2.2:3101';
  const pilote = 'http://10.0.2.2:3102';
  final refus = throwsA(isA<CibleInterdite>());

  test('accepte les adresses données par le lanceur', () {
    expect(() => verifierAdresses(api: api, pilote: pilote), returnsNormally);
    expect(() => verifierBase('grandtaxi_e2e_test'), returnsNormally);
  });

  test('refuse une adresse absente, sans port, ou celle de développement', () {
    for (final a in ['', 'http://10.0.2.2', 'http://10.0.2.2:3000', 'http://localhost:3000/']) {
      expect(
        () => verifierAdresses(api: a, pilote: pilote),
        refus,
        reason: 'API_URL=$a',
      );
      expect(
        () => verifierAdresses(api: api, pilote: a),
        refus,
        reason: 'PILOTE_URL=$a',
      );
    }
    expect(() => verifierAdresses(api: api, pilote: api), refus);
  });

  test('refuse une base dont le nom ne finit pas par _test', () {
    for (final b in ['grandtaxi', '', null]) {
      expect(() => verifierBase(b), refus, reason: 'base $b');
    }
  });
}
