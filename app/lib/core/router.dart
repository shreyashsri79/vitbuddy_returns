import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/academia/academia_shell.dart';
import '../features/feed/feed_screens.dart';
import '../features/food/food_screens.dart';
import '../features/gate_id/gate_qr.dart';
import '../features/home/home_screen.dart';
import '../features/hostel/hostel_shell.dart';
import '../features/more/more_screens.dart';
import '../features/onboarding/onboarding_screens.dart';
import '../features/social/social_shell.dart';
import 'auth/session_provider.dart';

final routerProvider = Provider<GoRouter>((ref) {
  final sessionAsync = ref.watch(sessionProvider);

  return GoRouter(
    initialLocation: '/home',
    redirect: (context, state) {
      if (sessionAsync.isLoading) return null; // splash handled by app.dart
      final session = sessionAsync.valueOrNull;
      final loc = state.matchedLocation;
      final onboarding =
          loc == '/login' || loc == '/register' || loc == '/otp' || loc == '/profile-setup';

      if (session == null) return onboarding && loc != '/profile-setup' ? null : '/login';
      if (session.profile == null) return loc == '/profile-setup' ? null : '/profile-setup';
      if (onboarding) return '/home';
      return null;
    },
    routes: [
      // Onboarding
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/register', builder: (_, __) => const RegisterScreen()),
      GoRoute(
        path: '/otp',
        builder: (_, state) => OtpScreen(email: state.extra as String? ?? ''),
      ),
      GoRoute(path: '/profile-setup', builder: (_, __) => const ProfileSetupScreen()),
      // Pushed full-screen routes (escape the tab shell)
      GoRoute(path: '/gate-id', builder: (_, __) => const GateQrScreen()),
      GoRoute(path: '/food/cart', builder: (_, __) => const CartScreen()),
      GoRoute(path: '/food/orders', builder: (_, __) => const OrdersScreen()),
      GoRoute(
        path: '/food/track/:id',
        builder: (_, state) => OrderTrackerScreen(orderId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/feed/post/:id',
        builder: (_, state) => PostDetailScreen(postId: state.pathParameters['id']!),
      ),
      GoRoute(path: '/feed/new-post', builder: (_, __) => const NewPostScreen()),
      GoRoute(path: '/faculty', builder: (_, __) => const FacultyScreen()),
      GoRoute(path: '/lost-found', builder: (_, __) => const LostFoundScreen()),
      // 4-tab shell — spec 07 §1
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => _ShellScaffold(shell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: '/home', builder: (_, __) => const HomeScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/social', builder: (_, __) => const SocialShell()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/academia', builder: (_, __) => const AcademiaShell()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/hostel', builder: (_, __) => const HostelShell()),
          ]),
        ],
      ),
    ],
  );
});

class _ShellScaffold extends StatelessWidget {
  const _ShellScaffold({required this.shell});

  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: shell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: shell.currentIndex,
        onDestinationSelected: (i) =>
            shell.goBranch(i, initialLocation: i == shell.currentIndex),
        destinations: const [
          NavigationDestination(
              icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(
              icon: Icon(Icons.forum_outlined),
              selectedIcon: Icon(Icons.forum),
              label: 'Social'),
          NavigationDestination(
              icon: Icon(Icons.school_outlined),
              selectedIcon: Icon(Icons.school),
              label: 'Academia'),
          NavigationDestination(
              icon: Icon(Icons.restaurant_outlined),
              selectedIcon: Icon(Icons.restaurant),
              label: 'Hostel & Food'),
        ],
      ),
    );
  }
}
