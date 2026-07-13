import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/design.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/common.dart';
import '../../core/widgets/interactive.dart';
import '../../data/api/providers.dart';
import '../../data/models/services.dart';
import '../feed/feed_screens.dart';
import '../more/more_screens.dart';

class SocialShell extends StatelessWidget {
  const SocialShell({super.key});

  @override
  Widget build(BuildContext context) {
    return const NestedTabScaffold(
      title: 'Social',
      tabs: ['Announcements', 'Community', 'Buy & Sell', 'Cab Share'],
      children: [
        AnnouncementsTab(),
        CommunityTab(),
        MarketTab(),
        CabShareTab(),
      ],
    );
  }
}

class MarketTab extends ConsumerStatefulWidget {
  const MarketTab({super.key});

  @override
  ConsumerState<MarketTab> createState() => _MarketTabState();
}

class _MarketTabState extends ConsumerState<MarketTab> {
  ListingCategory? _filter;

  @override
  Widget build(BuildContext context) {
    final listings = ref.watch(listingsProvider(_filter));
    return Column(
      children: [
        SizedBox(
          height: 52,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: Ds.sPage, vertical: Ds.sTight),
            children: [
              FilterChip(
                label: const Text('All'),
                selected: _filter == null,
                onSelected: (_) => setState(() => _filter = null),
              ),
              for (final c in ListingCategory.values)
                Padding(
                  padding: const EdgeInsets.only(left: Ds.sTight),
                  child: FilterChip(
                    label: Text('${c.emoji} ${c.label}'),
                    selected: _filter == c,
                    onSelected: (_) => setState(() => _filter = c),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: AsyncView(
            value: listings,
            onRetry: () => ref.invalidate(listingsProvider(_filter)),
            builder: (list) => list.isEmpty
                ? const AnimatedEmptyState(
                    icon: Icons.storefront, message: 'No listings in this category')
                : RefreshIndicator(
                    onRefresh: () => ref.refresh(listingsProvider(_filter).future),
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(Ds.sPage, 0, Ds.sPage, Ds.sPage),
                      itemCount: list.length,
                      separatorBuilder: (_, __) => const SizedBox(height: Ds.sTight),
                      itemBuilder: (context, i) {
                        final l = list[i];
                        final daysLeft = l.expiresAt.difference(DateTime.now()).inDays;
                        return PressableCard(
                          onTap: () =>
                              showSnack(context, 'In-app chat with seller — lands with backend'),
                          child: ListTile(
                            leading:
                                Text(l.category.emoji, style: const TextStyle(fontSize: 28)),
                            title: Text(l.title),
                            subtitle: Text('${l.seller.display} · expires in ${daysLeft}d'),
                            trailing: Text(formatPaise(l.pricePaise),
                                style: Theme.of(context).textTheme.titleMedium),
                          ),
                        );
                      },
                    ),
                  ),
          ),
        ),
      ],
    );
  }
}

class CabShareTab extends ConsumerWidget {
  const CabShareTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final trips = ref.watch(cabTripsProvider);
    return AsyncView(
      value: trips,
      onRetry: () => ref.invalidate(cabTripsProvider),
      builder: (list) => list.isEmpty
          ? const AnimatedEmptyState(icon: Icons.local_taxi, message: 'No open trips right now')
          : RefreshIndicator(
              onRefresh: () => ref.refresh(cabTripsProvider.future),
              child: ListView.separated(
                padding: const EdgeInsets.all(Ds.sPage),
                itemCount: list.length,
                separatorBuilder: (_, __) => const SizedBox(height: Ds.sTight),
                itemBuilder: (context, i) {
                  final t = list[i];
                  return PressableCard(
                    onTap: () => _showTripSheet(context, ref, t),
                    child: ListTile(
                      leading: const Text('🚕', style: TextStyle(fontSize: 26)),
                      title: Text(t.destination),
                      subtitle: Text(formatDateTime(t.departsAt)),
                      trailing: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text('${t.membersCount}/${t.seatsTotal}',
                              style: Theme.of(context).textTheme.titleMedium),
                          Text(t.isFull ? 'Full' : 'seats',
                              style: Theme.of(context).textTheme.bodySmall),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
    );
  }

  /// Trip detail bottom sheet — spec 07 §2B.
  void _showTripSheet(BuildContext context, WidgetRef ref, CabTrip trip) {
    showModalBottomSheet<void>(
      context: context,
      builder: (sheetCtx) => Padding(
        padding: const EdgeInsets.fromLTRB(Ds.sPage, 0, Ds.sPage, Ds.sPage * 2),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('🚕 ${trip.destination}',
                style: Theme.of(sheetCtx).textTheme.titleLarge, textAlign: TextAlign.center),
            const SizedBox(height: Ds.sPage),
            ListTile(
              dense: true,
              leading: const Icon(Icons.schedule),
              title: Text(formatDateTime(trip.departsAt)),
            ),
            ListTile(
              dense: true,
              leading: const Icon(Icons.event_seat),
              title: Text('${trip.membersCount} of ${trip.seatsTotal} seats filled'),
            ),
            if (trip.notes != null)
              ListTile(
                dense: true,
                leading: const Icon(Icons.sticky_note_2_outlined),
                title: Text(trip.notes!),
              ),
            ListTile(
              dense: true,
              leading: const Icon(Icons.person),
              title: AuthorChip(author: trip.creator),
            ),
            const SizedBox(height: Ds.sInner),
            FilledButton(
              onPressed: trip.joined || trip.isFull
                  ? null
                  : () async {
                      HapticFeedback.mediumImpact();
                      try {
                        await ref.read(servicesApiProvider).joinCabTrip(trip.id);
                        ref.invalidate(cabTripsProvider);
                        if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                      } catch (e) {
                        if (sheetCtx.mounted) showSnack(sheetCtx, e.toString());
                      }
                    },
              child: Text(trip.joined ? 'Joined ✓' : (trip.isFull ? 'Trip full' : 'Join trip')),
            ),
          ],
        ),
      ),
    );
  }
}
