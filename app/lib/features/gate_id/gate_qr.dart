import 'dart:async';
import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/auth/session_provider.dart';

/// Offline rotating gate QR — spec 02 §5.1.
/// payload = CCGV1|<reg_no>|<T>|<base64url(HMAC-SHA256(secret, "gate:v1:regNo:T")[0..10))>
/// T = floor(unix_seconds / 30). Needs zero connectivity.
String gateQrPayload(String regNo, List<int> secret, DateTime now) {
  final t = now.toUtc().millisecondsSinceEpoch ~/ 1000 ~/ 30;
  final mac = Hmac(sha256, secret).convert(utf8.encode('gate:v1:$regNo:$t'));
  final tag = base64UrlEncode(mac.bytes.sublist(0, 10)).replaceAll('=', '');
  return 'CCGV1|$regNo|$t|$tag';
}

int secondsToRotation(DateTime now) => 30 - (now.toUtc().millisecondsSinceEpoch ~/ 1000) % 30;

class GateQrScreen extends ConsumerStatefulWidget {
  const GateQrScreen({super.key});

  @override
  ConsumerState<GateQrScreen> createState() => _GateQrScreenState();
}

class _GateQrScreenState extends ConsumerState<GateQrScreen> {
  late final Timer _timer;
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => setState(() => _now = DateTime.now()));
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider).valueOrNull;
    if (session == null) return const SizedBox.shrink();

    final payload = gateQrPayload(session.user.regNo, base64Decode(session.gateSecretB64), _now);
    final remaining = secondsToRotation(_now);
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Campus ID')),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(session.user.fullName, style: Theme.of(context).textTheme.headlineSmall),
              Text(session.user.regNo, style: Theme.of(context).textTheme.titleMedium?.copyWith(color: scheme.primary)),
              if (session.profile != null)
                Text('${session.profile!.hostelBlock} · Room ${session.profile!.roomNo}',
                    style: Theme.of(context).textTheme.bodySmall),
              const SizedBox(height: 24),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: scheme.outlineVariant),
                ),
                child: QrImageView(data: payload, size: 240),
              ),
              const SizedBox(height: 20),
              SizedBox(
                width: 240,
                child: Row(
                  children: [
                    Expanded(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(4),
                        child: LinearProgressIndicator(value: remaining / 30, minHeight: 6),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Text('${remaining}s'),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Text(
                'Rotates every 30s · works offline\nShow at library gate or mess scanner',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Compact home-screen card that opens the full-screen QR.
class GateQrCard extends ConsumerWidget {
  const GateQrCard({super.key, required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider).valueOrNull;
    if (session == null) return const SizedBox.shrink();
    final payload = gateQrPayload(
        session.user.regNo, base64Decode(session.gateSecretB64), DateTime.now());
    final scheme = Theme.of(context).colorScheme;

    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)),
                child: QrImageView(data: payload, size: 64),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Campus ID', style: Theme.of(context).textTheme.titleMedium),
                    Text(session.user.regNo, style: TextStyle(color: scheme.primary)),
                    Text('Tap for gate & mess check-in',
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right),
            ],
          ),
        ),
      ),
    );
  }
}
