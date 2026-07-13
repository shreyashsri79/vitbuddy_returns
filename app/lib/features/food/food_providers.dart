import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/api/providers.dart';
import '../../data/models/food.dart';

final vendorsProvider = FutureProvider.autoDispose<List<Vendor>>(
    (ref) => ref.watch(foodApiProvider).listVendors());

final menuProvider = FutureProvider.autoDispose.family<List<MenuCategory>, String>(
    (ref, vendorId) => ref.watch(foodApiProvider).getMenu(vendorId));

final ordersProvider = FutureProvider.autoDispose<List<Order>>(
    (ref) => ref.watch(foodApiProvider).listOrders());

/// Live order view: refetches every 3s while active (poll fallback; SSE
/// replaces this when the real backend lands — spec 05 §2).
final orderWatchProvider =
    StreamProvider.autoDispose.family<Order, String>((ref, orderId) async* {
  final api = ref.watch(foodApiProvider);
  var order = await api.getOrder(orderId);
  yield order;
  while (order.status.isActive) {
    await Future<void>.delayed(const Duration(seconds: 3));
    order = await api.getOrder(orderId);
    yield order;
  }
});

/// Single-vendor local cart. Switching vendor clears it (spec: one order = one vendor).
class CartNotifier extends Notifier<List<CartLine>> {
  String? vendorId;

  @override
  List<CartLine> build() => [];

  void add(MenuItem item) {
    if (vendorId != item.vendorId) {
      vendorId = item.vendorId;
      state = [];
    }
    final i = state.indexWhere((l) => l.item.id == item.id);
    state = i >= 0
        ? ([...state]..[i] = state[i].copyWith(quantity: state[i].quantity + 1))
        : [...state, CartLine(item: item, quantity: 1)];
  }

  void remove(MenuItem item) {
    final i = state.indexWhere((l) => l.item.id == item.id);
    if (i < 0) return;
    final line = state[i];
    state = line.quantity > 1
        ? ([...state]..[i] = line.copyWith(quantity: line.quantity - 1))
        : ([...state]..removeAt(i));
  }

  int qtyOf(String itemId) =>
      state.where((l) => l.item.id == itemId).fold(0, (s, l) => s + l.quantity);

  int get totalPaise => state.fold(0, (s, l) => s + l.totalPaise);

  void clear() {
    vendorId = null;
    state = [];
  }
}

final cartProvider = NotifierProvider<CartNotifier, List<CartLine>>(CartNotifier.new);
