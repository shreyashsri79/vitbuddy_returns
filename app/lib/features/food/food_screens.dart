// Pushed food routes: cart/checkout, live tracker, order history.
// Vendor browsing lives in the Hostel & Food shell (PreOrderTab).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/theme/design.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/common.dart';
import '../../core/widgets/interactive.dart';
import '../../data/api/providers.dart';
import '../../data/models/food.dart';
import 'food_providers.dart';

class CartScreen extends ConsumerStatefulWidget {
  const CartScreen({super.key});

  @override
  ConsumerState<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends ConsumerState<CartScreen> {
  bool _busy = false;

  Future<void> _checkout() async {
    final cartN = ref.read(cartProvider.notifier);
    final lines = ref.read(cartProvider);
    if (lines.isEmpty || cartN.vendorId == null) return;
    setState(() => _busy = true);
    HapticFeedback.mediumImpact();
    try {
      // Fake mode skips the Razorpay sheet; real impl opens the SDK here (spec 05 §8).
      final order = await ref.read(foodApiProvider).createOrder(
            vendorId: cartN.vendorId!,
            lines: lines,
          );
      cartN.clear();
      ref.invalidate(ordersProvider);
      if (mounted) context.pushReplacement('/food/track/${order.id}');
    } catch (e) {
      if (mounted) showSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lines = ref.watch(cartProvider);
    final cartN = ref.read(cartProvider.notifier);
    return Scaffold(
      appBar: AppBar(title: const Text('Cart')),
      body: lines.isEmpty
          ? const AnimatedEmptyState(icon: Icons.shopping_cart_outlined, message: 'Cart is empty')
          : ListView(
              padding: const EdgeInsets.all(Ds.sPage),
              children: [
                for (final l in lines)
                  ListTile(
                    leading: VegDot(isVeg: l.item.isVeg),
                    title: Text(l.item.name),
                    subtitle: Text(formatPaise(l.item.pricePaise)),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                            onPressed: () => cartN.remove(l.item),
                            icon: const Icon(Icons.remove_circle_outline)),
                        Text('${l.quantity}', style: Theme.of(context).textTheme.titleMedium),
                        IconButton(
                            onPressed: () => cartN.add(l.item),
                            icon: const Icon(Icons.add_circle_outline)),
                      ],
                    ),
                  ),
                const Divider(),
                ListTile(
                  title: const Text('Total'),
                  trailing: Text(formatPaise(cartN.totalPaise),
                      style: Theme.of(context).textTheme.titleLarge),
                ),
              ],
            ),
      bottomNavigationBar: lines.isEmpty
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(Ds.sPage),
                child: FilledButton(
                  onPressed: _busy ? null : _checkout,
                  child: _busy
                      ? const SizedBox.square(
                          dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                      : Text('Pay ${formatPaise(cartN.totalPaise)} & place order'),
                ),
              ),
            ),
    );
  }
}

class OrderTrackerScreen extends ConsumerWidget {
  const OrderTrackerScreen({super.key, required this.orderId});

  final String orderId;

  static const _steps = [
    OrderStatus.placed,
    OrderStatus.accepted,
    OrderStatus.preparing,
    OrderStatus.ready,
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orderAsync = ref.watch(orderWatchProvider(orderId));
    return Scaffold(
      appBar: AppBar(title: const Text('Order status')),
      body: AsyncView(
        value: orderAsync,
        onRetry: () => ref.invalidate(orderWatchProvider(orderId)),
        builder: (order) {
          final stepIndex = _steps.indexOf(order.status);
          return ListView(
            padding: const EdgeInsets.all(Ds.sPage),
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(Ds.sPage),
                  child: Column(
                    children: [
                      Text(order.vendorName, style: Theme.of(context).textTheme.titleMedium),
                      Text(order.shortCode, style: Theme.of(context).textTheme.headlineMedium),
                      const SizedBox(height: Ds.sTight),
                      if (order.status == OrderStatus.cancelled)
                        const Chip(label: Text('Cancelled'))
                      else if (order.status == OrderStatus.completed)
                        const Chip(label: Text('Picked up ✓'))
                      else ...[
                        for (var i = 0; i < _steps.length; i++)
                          ListTile(
                            dense: true,
                            leading: AnimatedSwitcher(
                              duration: Ds.dur,
                              switchInCurve: Ds.curve,
                              child: Icon(
                                i <= stepIndex
                                    ? Icons.check_circle
                                    : Icons.radio_button_unchecked,
                                key: ValueKey(i <= stepIndex),
                                color: i <= stepIndex ? Colors.green : null,
                              ),
                            ),
                            title: Text(_steps[i].label),
                            trailing: i == stepIndex && order.status != OrderStatus.ready
                                ? Text('${order.queueAhead} ahead · ${formatEta(order.etaSeconds)}')
                                : null,
                          ),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(height: Ds.sPage),
              if (order.status == OrderStatus.ready && order.pickupTokenPayload != null) ...[
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(Ds.sPage),
                    child: Column(
                      children: [
                        Text('Show at counter', style: Theme.of(context).textTheme.titleMedium),
                        const SizedBox(height: Ds.sInner),
                        Container(
                          padding: const EdgeInsets.all(Ds.sInner),
                          color: Colors.white,
                          child: QrImageView(data: order.pickupTokenPayload!, size: 200),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: Ds.sPage),
              ],
              const SectionHeader('Items'),
              for (final it in order.items)
                ListTile(
                  dense: true,
                  title: Text('${it.quantity} × ${it.name}'),
                  trailing: Text(formatPaise(it.pricePaise * it.quantity)),
                ),
              const Divider(),
              ListTile(
                title: const Text('Paid'),
                trailing: Text(formatPaise(order.totalPaise),
                    style: Theme.of(context).textTheme.titleMedium),
              ),
              if (order.status == OrderStatus.placed || order.status == OrderStatus.accepted)
                TextButton(
                  onPressed: () async {
                    try {
                      await ref.read(foodApiProvider).cancelOrder(order.id);
                      ref.invalidate(orderWatchProvider(orderId));
                      ref.invalidate(ordersProvider);
                    } catch (e) {
                      if (context.mounted) showSnack(context, e.toString());
                    }
                  },
                  child: const Text('Cancel order', style: TextStyle(color: Colors.red)),
                ),
            ],
          );
        },
      ),
    );
  }
}

class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orders = ref.watch(ordersProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('My orders')),
      body: AsyncView(
        value: orders,
        onRetry: () => ref.invalidate(ordersProvider),
        builder: (list) => list.isEmpty
            ? const AnimatedEmptyState(icon: Icons.receipt_long, message: 'No orders yet')
            : RefreshIndicator(
                onRefresh: () => ref.refresh(ordersProvider.future),
                child: ListView.separated(
                  padding: const EdgeInsets.all(Ds.sPage),
                  itemCount: list.length,
                  separatorBuilder: (_, __) => const SizedBox(height: Ds.sTight),
                  itemBuilder: (context, i) {
                    final o = list[i];
                    return PressableCard(
                      onTap: () => context.push('/food/track/${o.id}'),
                      child: ListTile(
                        title: Text('${o.vendorName} · ${o.shortCode}'),
                        subtitle: Text('${o.status.label} · ${timeAgo(o.createdAt)}'),
                        trailing: Text(formatPaise(o.totalPaise)),
                      ),
                    );
                  },
                ),
              ),
      ),
    );
  }
}
