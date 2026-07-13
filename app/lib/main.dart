import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // Firebase / push init lands with backend M1 (spec agent-assist/05 §7).
  runApp(const ProviderScope(child: VitBuddyApp()));
}
