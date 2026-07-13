import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/design.dart';
import '../../core/utils/format.dart';
import '../../core/utils/mess_clock.dart';
import '../../core/widgets/common.dart';
import '../../core/widgets/interactive.dart';
import '../../data/api/providers.dart';
import '../../data/models/food.dart';
import '../../data/models/services.dart';
import '../food/food_providers.dart';
import '../home/home_screen.dart' show MessPulseCard;
import '../more/more_screens.dart';

class HostelShell extends StatelessWidget {
  const HostelShell({super.key});

  @override
  Widget build(BuildContext context) {
    return const NestedTabScaffold(
      title: 'Hostel & Food',
      tabs: ['Mess Menu', 'Pre-Order', 'Gatepass'],
      children: [MessTab(), PreOrderTab(), GatepassTab()],
    );
  }
}

class MessTab extends ConsumerWidget {
  const MessTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mess = ref.watch(messProvider);
    final session = MessClock.current(DateTime.now());
    return AsyncView(
      value: mess,
      onRetry: () => ref.invalidate(messProvider),
      builder: (meals) => RefreshIndicator(
        onRefresh: () => ref.refresh(messProvider.future),
        child: ListView(
          padding: const EdgeInsets.all(Ds.sPage),
          children: [
            const MessPulseCard(),
            SectionHeader(formatDay(DateTime.now())),
            for (final m in meals)
              Padding(
                padding: const EdgeInsets.only(bottom: Ds.sInner),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(Ds.sPage),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            if (m.meal == session.meal && session.isLive)
                              const Padding(
                                padding: EdgeInsets.only(right: 6),
                                child: Text('🟢', style: TextStyle(fontSize: 12)),
                              ),
                            Expanded(
                                child: Text(m.meal.label,
                                    style: Theme.of(context).textTheme.titleMedium)),
                            VoteButton(
                              icon: Icons.thumb_up,
                              active: m.myVote == 1,
                              activeColor: Colors.green,
                              onTap: () => _vote(context, ref, m, 1),
                            ),
                            Text('${m.score}'),
                            VoteButton(
                              icon: Icons.thumb_down,
                              active: m.myVote == -1,
                              activeColor: Colors.red,
                              onTap: () => _vote(context, ref, m, -1),
                            ),
                          ],
                        ),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [for (final item in m.items) Chip(label: Text(item))],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _vote(BuildContext context, WidgetRef ref, MessMeal m, int value) async {
    try {
      await ref
          .read(servicesApiProvider)
          .voteMeal(DateTime.now(), m.meal, m.myVote == value ? 0 : value);
      ref.invalidate(messProvider);
    } catch (e) {
      if (context.mounted) showSnack(context, e.toString());
    }
  }
}

/// 2-column vendor grid; tap opens modal menu sheet — spec 07 §2D.
class PreOrderTab extends ConsumerWidget {
  const PreOrderTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final vendors = ref.watch(vendorsProvider);
    final cart = ref.watch(cartProvider);
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      floatingActionButton: cart.isEmpty
          ? null
          : FloatingActionButton.extended(
              heroTag: 'cartfab',
              onPressed: () => context.push('/food/cart'),
              icon: const Icon(Icons.shopping_cart),
              label: Text(formatPaise(ref.read(cartProvider.notifier).totalPaise)),
            ),
      body: AsyncView(
        value: vendors,
        onRetry: () => ref.invalidate(vendorsProvider),
        builder: (list) => RefreshIndicator(
          onRefresh: () => ref.refresh(vendorsProvider.future),
          child: GridView.builder(
            padding: const EdgeInsets.all(Ds.sPage),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              mainAxisSpacing: Ds.sInner,
              crossAxisSpacing: Ds.sInner,
              childAspectRatio: 0.95,
            ),
            itemCount: list.length,
            itemBuilder: (context, i) {
              final v = list[i];
              return PressableCard(
                onTap: v.isOpen ? () => _showMenuSheet(context, v) : null,
                child: Padding(
                  padding: const EdgeInsets.all(Ds.sInner),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(v.emoji, style: const TextStyle(fontSize: 40)),
                      const Spacer(),
                      Text(v.name, style: Theme.of(context).textTheme.titleSmall),
                      Text(v.location,
                          style: Theme.of(context)
                              .textTheme
                              .bodySmall
                              ?.copyWith(color: scheme.onSurfaceVariant)),
                      const SizedBox(height: Ds.sTight),
                      Row(
                        children: [
                          Container(
                            padding:
                                const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: v.isOpen
                                  ? Colors.green.withValues(alpha: 0.15)
                                  : scheme.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(Ds.rButton),
                            ),
                            child: Text(
                              v.isOpen ? 'OPEN' : 'CLOSED',
                              style: TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                color: v.isOpen
                                    ? Colors.green.shade700
                                    : scheme.onSurfaceVariant,
                              ),
                            ),
                          ),
                          const Spacer(),
                          if (v.isOpen)
                            Text('${v.queueLength} in queue',
                                style: Theme.of(context).textTheme.bodySmall),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ),
    );
  }

  void _showMenuSheet(BuildContext context, Vendor vendor) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.85,
        minChildSize: 0.5,
        maxChildSize: 0.95,
        builder: (sheetCtx, scrollController) =>
            _VendorMenuSheet(vendor: vendor, scrollController: scrollController),
      ),
    );
  }
}

class _VendorMenuSheet extends ConsumerWidget {
  const _VendorMenuSheet({required this.vendor, required this.scrollController});

  final Vendor vendor;
  final ScrollController scrollController;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final menu = ref.watch(menuProvider(vendor.id));
    final cart = ref.watch(cartProvider);
    final cartN = ref.read(cartProvider.notifier);
    final scheme = Theme.of(context).colorScheme;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: Ds.sPage),
          child: Row(
            children: [
              Text(vendor.emoji, style: const TextStyle(fontSize: 28)),
              const SizedBox(width: Ds.sInner),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(vendor.name, style: Theme.of(context).textTheme.titleLarge),
                    Text('${vendor.location} · ${formatEta(vendor.avgPrepSeconds)} prep',
                        style: Theme.of(context)
                            .textTheme
                            .bodySmall
                            ?.copyWith(color: scheme.onSurfaceVariant)),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: Ds.sTight),
        Expanded(
          child: AsyncView(
            value: menu,
            onRetry: () => ref.invalidate(menuProvider(vendor.id)),
            builder: (categories) => ListView(
              controller: scrollController,
              padding: const EdgeInsets.fromLTRB(Ds.sPage, 0, Ds.sPage, 96),
              children: [
                for (final cat in categories) ...[
                  SectionHeader(cat.name),
                  for (final item in cat.items)
                    Padding(
                      padding: const EdgeInsets.only(bottom: Ds.sTight),
                      child: Card(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                              horizontal: Ds.sPage, vertical: Ds.sTight),
                          child: Row(
                            children: [
                              VegDot(isVeg: item.isVeg),
                              const SizedBox(width: Ds.sInner),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(item.name,
                                        style: TextStyle(
                                            decoration: item.isAvailable
                                                ? null
                                                : TextDecoration.lineThrough)),
                                    if (item.description != null)
                                      Text(item.description!,
                                          style:
                                              Theme.of(context).textTheme.bodySmall),
                                    Text(formatPaise(item.pricePaise),
                                        style:
                                            Theme.of(context).textTheme.titleSmall),
                                  ],
                                ),
                              ),
                              if (!item.isAvailable)
                                const Text('Out of stock',
                                    style: TextStyle(color: Colors.red, fontSize: 12))
                              else
                                _QtyStepper(
                                  qty: cartN.qtyOf(item.id),
                                  onAdd: () {
                                    HapticFeedback.mediumImpact();
                                    cartN.add(item);
                                  },
                                  onRemove: () => cartN.remove(item),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                ],
              ],
            ),
          ),
        ),
        // Sticky cart bar — spec 07 §2D.
        AnimatedContainer(
          duration: Ds.dur,
          curve: Ds.curve,
          height: cart.isEmpty ? 0 : 76,
          child: cart.isEmpty
              ? const SizedBox.shrink()
              : Padding(
                  padding: const EdgeInsets.fromLTRB(Ds.sPage, 0, Ds.sPage, Ds.sPage),
                  child: FilledButton(
                    onPressed: () {
                      Navigator.pop(context);
                      context.push('/food/cart');
                    },
                    child: Text(
                        'View cart · ${cart.fold<int>(0, (s, l) => s + l.quantity)} items · ${formatPaise(cartN.totalPaise)}'),
                  ),
                ),
        ),
      ],
    );
  }
}

class _QtyStepper extends StatelessWidget {
  const _QtyStepper({required this.qty, required this.onAdd, required this.onRemove});

  final int qty;
  final VoidCallback onAdd;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    if (qty == 0) return OutlinedButton(onPressed: onAdd, child: const Text('ADD'));
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(onPressed: onRemove, icon: const Icon(Icons.remove_circle_outline)),
        Text('$qty', style: Theme.of(context).textTheme.titleMedium),
        IconButton(onPressed: onAdd, icon: const Icon(Icons.add_circle_outline)),
      ],
    );
  }
}
