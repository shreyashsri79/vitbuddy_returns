import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:vitbuddy/app.dart';
import 'package:vitbuddy/features/gate_id/gate_qr.dart';

void main() {
  testWidgets('app boots to login when logged out', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const ProviderScope(child: VitBuddyApp()));
    await tester.pumpAndSettle();
    expect(find.text('VITBuddy'), findsOneWidget);
    expect(find.text('Sign in'), findsOneWidget);
  });

  test('gate QR payload matches spec shape and rotates per 30s window', () {
    final secret = List<int>.generate(32, (i) => i);
    final t0 = DateTime.utc(2026, 7, 12, 10, 0, 0);
    final sameWindow = DateTime.utc(2026, 7, 12, 10, 0, 29);
    final nextWindow = DateTime.utc(2026, 7, 12, 10, 0, 31);

    final p0 = gateQrPayload('22BCE1234', secret, t0);
    expect(p0, startsWith('CCGV1|22BCE1234|'));
    expect(p0.split('|'), hasLength(4));
    expect(gateQrPayload('22BCE1234', secret, sameWindow), p0);
    expect(gateQrPayload('22BCE1234', secret, nextWindow), isNot(p0));
  });
}
