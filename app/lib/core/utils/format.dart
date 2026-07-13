import 'package:intl/intl.dart';

final _rupee = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
final _rupeeP = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 2);

/// 4500 paise → "₹45"; 4550 → "₹45.50".
String formatPaise(int paise) =>
    paise % 100 == 0 ? _rupee.format(paise ~/ 100) : _rupeeP.format(paise / 100);

String formatTime(DateTime dt) => DateFormat('h:mm a').format(dt.toLocal());

String formatDay(DateTime dt) => DateFormat('EEE, d MMM').format(dt.toLocal());

String formatDateTime(DateTime dt) => DateFormat('EEE, d MMM · h:mm a').format(dt.toLocal());

String timeAgo(DateTime dt) {
  final diff = DateTime.now().difference(dt);
  if (diff.inMinutes < 1) return 'just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
  if (diff.inHours < 24) return '${diff.inHours}h ago';
  if (diff.inDays < 7) return '${diff.inDays}d ago';
  return formatDay(dt);
}

String formatEta(int seconds) {
  if (seconds <= 0) return 'now';
  final m = (seconds / 60).ceil();
  return '~$m min';
}
