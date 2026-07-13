import 'package:flutter/material.dart';

import '../../data/models/services.dart';

/// Meal-window logic driving the home "Pulse" widget — spec 07 §2A.
class MessSession {
  const MessSession({required this.meal, required this.isLive, required this.startsLabel});

  final MealType meal;
  final bool isLive;

  /// e.g. '4:30 PM' — start time of the (next) meal; empty when live.
  final String startsLabel;
}

abstract final class MessClock {
  /// (startHour, startMinute, endHour, endMinute) per meal.
  static const windows = <MealType, (int, int, int, int)>{
    MealType.breakfast: (7, 30, 9, 0),
    MealType.lunch: (12, 0, 14, 0),
    MealType.snacks: (16, 30, 18, 0),
    MealType.dinner: (19, 0, 21, 0),
  };

  static MessSession current(DateTime now) {
    final minutes = now.hour * 60 + now.minute;
    for (final e in windows.entries) {
      final (sh, sm, eh, em) = e.value;
      if (minutes >= sh * 60 + sm && minutes < eh * 60 + em) {
        return MessSession(meal: e.key, isLive: true, startsLabel: '');
      }
    }
    // Next upcoming window today, else tomorrow's breakfast.
    for (final e in windows.entries) {
      final (sh, sm, _, _) = e.value;
      if (minutes < sh * 60 + sm) {
        return MessSession(meal: e.key, isLive: false, startsLabel: _label(sh, sm));
      }
    }
    final (sh, sm, _, _) = windows[MealType.breakfast]!;
    return MessSession(meal: MealType.breakfast, isLive: false, startsLabel: _label(sh, sm));
  }

  static String _label(int h, int m) {
    final t = TimeOfDay(hour: h, minute: m);
    final period = t.period == DayPeriod.am ? 'AM' : 'PM';
    final hh = t.hourOfPeriod == 0 ? 12 : t.hourOfPeriod;
    return '$hh:${m.toString().padLeft(2, '0')} $period';
  }
}
