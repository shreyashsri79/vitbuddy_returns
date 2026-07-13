import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/auth/session_provider.dart';
import '../../core/theme/design.dart';
import '../../core/theme/theme_data.dart';
import '../../core/utils/format.dart';
import '../../core/utils/mess_clock.dart';
import '../../core/widgets/common.dart';
import '../../core/widgets/interactive.dart';
import '../../data/models/academics.dart';
import '../../data/models/feed.dart';
import '../../data/models/food.dart';
import '../academics/academics_screens.dart';
import '../feed/feed_screens.dart';
import '../food/food_providers.dart';
import '../gate_id/gate_qr.dart';
import '../more/more_screens.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider).valueOrNull;
    final orders = ref.watch(ordersProvider).valueOrNull ?? const <Order>[];
    final activeOrder = orders.where((o) => o.status.isActive).firstOrNull;
    final announcements =
        ref.watch(announcementsProvider(null)).valueOrNull ?? const <Announcement>[];

    final firstName = session?.user.fullName.split(' ').first ?? '';
    final hour = DateTime.now().hour;
    final greeting = hour < 12 ? 'Good morning' : (hour < 17 ? 'Good afternoon' : 'Good evening');
    final brightness = Theme.of(context).brightness;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(greeting,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.onSurfaceVariant)),
            Text(firstName),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Toggle theme',
            icon: AnimatedSwitcher(
              duration: Ds.dur,
              switchInCurve: Ds.curve,
              transitionBuilder: (child, anim) => FadeTransition(
                opacity: anim,
                child: ScaleTransition(scale: anim, child: child),
              ),
              child: Icon(
                brightness == Brightness.dark ? Icons.light_mode : Icons.dark_mode,
                key: ValueKey(brightness),
              ),
            ),
            onPressed: () => ref.read(themeModeProvider.notifier).toggle(brightness),
          ),
          Padding(
            padding: const EdgeInsets.only(right: Ds.sPage),
            child: GestureDetector(
              onTap: () => _showProfileSheet(context, ref),
              child: CircleAvatar(
                radius: 18,
                child: Text(firstName.isEmpty ? '?' : firstName[0]),
              ),
            ),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(ordersProvider);
          ref.invalidate(announcementsProvider(null));
          ref.invalidate(messProvider);
        },
        child: ListView(
          padding: const EdgeInsets.all(Ds.sPage),
          children: [
            if (announcements.isNotEmpty) ...[
              _AnnouncementCarousel(items: announcements.take(3).toList()),
              const SizedBox(height: Ds.sInner),
            ],
            GateQrCard(onTap: () => context.push('/gate-id')),
            if (activeOrder != null) ...[
              const SizedBox(height: Ds.sInner),
              PressableCard(
                color: Theme.of(context).colorScheme.primaryContainer,
                onTap: () => context.push('/food/track/${activeOrder.id}'),
                child: ListTile(
                  leading: const Icon(Icons.ramen_dining),
                  title: Text('${activeOrder.vendorName} · ${activeOrder.shortCode}'),
                  subtitle: Text(activeOrder.status.label),
                  trailing: const Icon(Icons.chevron_right),
                ),
              ),
            ],
            const SizedBox(height: Ds.sInner),
            const MessPulseCard(),
            const SectionHeader("Today's classes"),
            const _TodayClasses(),
            const SectionHeader('Quick access'),
            Row(
              children: [
                Expanded(
                    child: _QuickAction(
                        icon: Icons.school,
                        label: 'Faculty\nHub',
                        onTap: () => context.push('/faculty'))),
                const SizedBox(width: Ds.sTight),
                Expanded(
                    child: _QuickAction(
                        icon: Icons.search,
                        label: 'Lost &\nFound',
                        onTap: () => context.push('/lost-found'))),
                const SizedBox(width: Ds.sTight),
                Expanded(
                    child: _QuickAction(
                        icon: Icons.receipt_long,
                        label: 'My\nOrders',
                        onTap: () => context.push('/food/orders'))),
                const SizedBox(width: Ds.sTight),
                Expanded(
                    child: _QuickAction(
                        icon: Icons.qr_code,
                        label: 'Campus\nID',
                        onTap: () => context.push('/gate-id'))),
              ],
            ),
            const SizedBox(height: Ds.sPage),
          ],
        ),
      ),
    );
  }

  void _showProfileSheet(BuildContext context, WidgetRef ref) {
    final session = ref.read(sessionProvider).valueOrNull;
    if (session == null) return;
    showModalBottomSheet<void>(
      context: context,
      builder: (sheetCtx) => Padding(
        padding: const EdgeInsets.fromLTRB(Ds.sPage, 0, Ds.sPage, Ds.sPage * 2),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircleAvatar(radius: 32, child: Text(session.user.fullName[0], style: const TextStyle(fontSize: 24))),
            const SizedBox(height: Ds.sInner),
            Text(session.user.fullName, style: Theme.of(context).textTheme.titleLarge),
            Text(session.user.regNo,
                style: TextStyle(color: Theme.of(context).colorScheme.primary)),
            if (session.profile != null)
              Text(
                  '${session.profile!.branch} · ${session.profile!.hostelBlock} ${session.profile!.roomNo} · Sem ${session.profile!.semesterIndex}',
                  style: Theme.of(context).textTheme.bodySmall),
            const SizedBox(height: Ds.sPage),
            Consumer(builder: (context, ref2, _) {
              final mode = ref2.watch(themeModeProvider);
              final brightness = Theme.of(context).brightness;
              return SwitchListTile(
                secondary: const Icon(Icons.dark_mode),
                title: const Text('Dark mode'),
                value: mode == ThemeMode.dark ||
                    (mode == ThemeMode.system && brightness == Brightness.dark),
                onChanged: (_) => ref2.read(themeModeProvider.notifier).toggle(brightness),
              );
            }),
            ListTile(
              leading: const Icon(Icons.logout, color: Colors.red),
              title: const Text('Sign out', style: TextStyle(color: Colors.red)),
              onTap: () {
                Navigator.pop(sheetCtx);
                ref.read(sessionProvider.notifier).logout();
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _AnnouncementCarousel extends StatefulWidget {
  const _AnnouncementCarousel({required this.items});

  final List<Announcement> items;

  @override
  State<_AnnouncementCarousel> createState() => _AnnouncementCarouselState();
}

class _AnnouncementCarouselState extends State<_AnnouncementCarousel> {
  final _controller = PageController(viewportFraction: 0.92);
  int _page = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Column(
      children: [
        SizedBox(
          height: 132,
          child: PageView.builder(
            controller: _controller,
            itemCount: widget.items.length,
            onPageChanged: (i) => setState(() => _page = i),
            itemBuilder: (context, i) {
              final a = widget.items[i];
              final featured = a.category == AnnouncementCategory.official ||
                  a.category == AnnouncementCategory.festivals;
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: PressableCard(
                  onTap: () => context.go('/social'),
                  child: Padding(
                    padding: const EdgeInsets.all(Ds.sInner),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(a.clubEmoji, style: const TextStyle(fontSize: 18)),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(a.clubName,
                                  style: Theme.of(context).textTheme.labelMedium,
                                  overflow: TextOverflow.ellipsis),
                            ),
                            if (featured)
                              Container(
                                padding:
                                    const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(
                                  color: scheme.primary,
                                  borderRadius: BorderRadius.circular(Ds.rButton),
                                ),
                                child: Text('Featured',
                                    style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w600,
                                        color: scheme.onPrimary)),
                              ),
                          ],
                        ),
                        const SizedBox(height: Ds.sTight),
                        Text(a.title,
                            style: Theme.of(context).textTheme.titleSmall,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis),
                        const Spacer(),
                        Text(timeAgo(a.createdAt),
                            style: Theme.of(context)
                                .textTheme
                                .bodySmall
                                ?.copyWith(color: scheme.onSurfaceVariant)),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: Ds.sTight),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (var i = 0; i < widget.items.length; i++)
              AnimatedContainer(
                duration: Ds.dur,
                curve: Ds.curve,
                margin: const EdgeInsets.symmetric(horizontal: 3),
                width: i == _page ? 18 : 6,
                height: 6,
                decoration: BoxDecoration(
                  color: i == _page ? scheme.primary : scheme.outlineVariant,
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

/// The "Pulse" widget — current/next mess meal by campus clock (spec 07 §2A).
class MessPulseCard extends ConsumerWidget {
  const MessPulseCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = MessClock.current(DateTime.now());
    final meals = ref.watch(messProvider).valueOrNull;
    final meal = meals?.where((m) => m.meal == session.meal).firstOrNull;
    final scheme = Theme.of(context).colorScheme;

    return PressableCard(
      onTap: () => context.go('/hostel'),
      child: Padding(
        padding: const EdgeInsets.all(Ds.sPage),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(session.isLive ? '🟢' : '⚪', style: const TextStyle(fontSize: 14)),
                const SizedBox(width: Ds.sTight),
                Text(
                  session.isLive
                      ? 'Live now · ${session.meal.label}'
                      : 'Next: ${session.meal.label} · ${session.startsLabel}',
                  style: Theme.of(context).textTheme.titleSmall,
                ),
                const Spacer(),
                Icon(Icons.chevron_right, color: scheme.onSurfaceVariant),
              ],
            ),
            if (meal != null) ...[
              const SizedBox(height: Ds.sTight),
              Text(meal.items.join(' · '),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context)
                      .textTheme
                      .bodySmall
                      ?.copyWith(color: scheme.onSurfaceVariant)),
            ],
          ],
        ),
      ),
    );
  }
}

class _TodayClasses extends ConsumerWidget {
  const _TodayClasses();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final meetings = ref.watch(slotMeetingsProvider).valueOrNull;
    final courses = ref.watch(coursesProvider).valueOrNull;

    if (meetings == null || courses == null) {
      return const Card(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Center(child: CircularProgressIndicator()),
        ),
      );
    }
    final bySlot = <String, UserCourse>{};
    for (final c in courses) {
      for (final code in c.slotCodes) {
        bySlot[code] = c;
      }
    }
    final day = DateTime.now().weekday;
    final today = meetings
        .where((m) => m.dayOfWeek == day && bySlot.containsKey(m.code))
        .toList()
      ..sort((a, b) => a.startsAt.compareTo(b.startsAt));

    if (today.isEmpty) {
      return const Card(
        child: Padding(
          padding: EdgeInsets.all(20),
          child: Center(child: Text('No classes today 🎉')),
        ),
      );
    }
    return PressableCard(
      onTap: () => context.go('/academia'),
      child: Column(
        children: [
          for (final m in today)
            ListTile(
              dense: true,
              leading: Text(m.startsAt, style: Theme.of(context).textTheme.labelLarge),
              title: Text('${bySlot[m.code]!.courseCode} · ${bySlot[m.code]!.courseTitle}'),
              subtitle: Text('${m.code}${m.isLab ? ' · Lab' : ''}'),
            ),
        ],
      ),
    );
  }
}

class _QuickAction extends StatelessWidget {
  const _QuickAction({required this.icon, required this.label, required this.onTap});

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return PressableCard(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: Column(
          children: [
            Icon(icon, color: Theme.of(context).colorScheme.primary),
            const SizedBox(height: 6),
            Text(label,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.labelSmall),
          ],
        ),
      ),
    );
  }
}
