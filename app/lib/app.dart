import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/auth/session_provider.dart';
import 'core/router.dart';
import 'core/theme/design.dart';
import 'core/theme/theme_data.dart';

class VitBuddyApp extends ConsumerWidget {
  const VitBuddyApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final themeMode = ref.watch(themeModeProvider);

    if (session.isLoading) {
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: buildTheme(Brightness.light),
        darkTheme: buildTheme(Brightness.dark),
        themeMode: themeMode,
        home: const Scaffold(body: Center(child: CircularProgressIndicator())),
      );
    }

    return MaterialApp.router(
      title: 'VITBuddy',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(Brightness.light),
      darkTheme: buildTheme(Brightness.dark),
      themeMode: themeMode,
      themeAnimationCurve: Ds.curve,
      themeAnimationDuration: Ds.dur,
      routerConfig: ref.watch(routerProvider),
    );
  }
}
