enum OrderStatus {
  pendingPayment,
  placed,
  accepted,
  preparing,
  ready,
  completed,
  cancelled;

  String get label => switch (this) {
        pendingPayment => 'Awaiting payment',
        placed => 'Order placed',
        accepted => 'Accepted',
        preparing => 'Preparing',
        ready => 'Ready for pickup',
        completed => 'Picked up',
        cancelled => 'Cancelled',
      };

  bool get isActive => switch (this) {
        placed || accepted || preparing || ready => true,
        _ => false,
      };
}

class Vendor {
  const Vendor({
    required this.id,
    required this.name,
    required this.location,
    required this.isOpen,
    required this.avgPrepSeconds,
    required this.queueLength,
    required this.emoji,
  });

  final String id;
  final String name;
  final String location;
  final bool isOpen;
  final int avgPrepSeconds;
  final int queueLength;

  /// Placeholder art while running offline; real images come with the backend.
  final String emoji;
}

class MenuItem {
  const MenuItem({
    required this.id,
    required this.vendorId,
    required this.name,
    required this.pricePaise,
    required this.isVeg,
    required this.isAvailable,
    this.description,
  });

  final String id;
  final String vendorId;
  final String name;
  final String? description;
  final int pricePaise;
  final bool isVeg;
  final bool isAvailable;
}

class MenuCategory {
  const MenuCategory({required this.id, required this.name, required this.items});

  final String id;
  final String name;
  final List<MenuItem> items;
}

class CartLine {
  const CartLine({required this.item, required this.quantity, this.note});

  final MenuItem item;
  final int quantity;
  final String? note;

  int get totalPaise => item.pricePaise * quantity;

  CartLine copyWith({int? quantity, String? note}) =>
      CartLine(item: item, quantity: quantity ?? this.quantity, note: note ?? this.note);
}

class OrderItem {
  const OrderItem({required this.name, required this.pricePaise, required this.quantity});

  final String name;
  final int pricePaise;
  final int quantity;
}

class Order {
  const Order({
    required this.id,
    required this.shortCode,
    required this.vendorId,
    required this.vendorName,
    required this.status,
    required this.items,
    required this.totalPaise,
    required this.createdAt,
    this.queueAhead = 0,
    this.etaSeconds = 0,
    this.pickupTokenPayload,
  });

  final String id;
  final String shortCode;
  final String vendorId;
  final String vendorName;
  final OrderStatus status;
  final List<OrderItem> items;
  final int totalPaise;
  final DateTime createdAt;
  final int queueAhead;
  final int etaSeconds;

  /// Signed QR payload shown at the counter; present once status >= placed.
  final String? pickupTokenPayload;

  Order copyWith({OrderStatus? status, int? queueAhead, int? etaSeconds, String? pickupTokenPayload}) =>
      Order(
        id: id,
        shortCode: shortCode,
        vendorId: vendorId,
        vendorName: vendorName,
        status: status ?? this.status,
        items: items,
        totalPaise: totalPaise,
        createdAt: createdAt,
        queueAhead: queueAhead ?? this.queueAhead,
        etaSeconds: etaSeconds ?? this.etaSeconds,
        pickupTokenPayload: pickupTokenPayload ?? this.pickupTokenPayload,
      );
}
