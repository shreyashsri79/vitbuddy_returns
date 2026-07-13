import 'package:flutter/material.dart';

/// Design system constants — spec agent-assist/07 §3.
/// No screen defines its own colors/radii/paddings/durations. Import these.
abstract final class Ds {
  // Brand
  static const brand = Color(0xFF2A5CFF);

  // Radius
  static const rCard = 16.0;
  static const rButton = 8.0;
  static const rSheet = 24.0;

  // Spacing
  static const sPage = 16.0;
  static const sInner = 12.0;
  static const sTight = 8.0;

  // Motion
  static const curve = Curves.easeOutCubic;
  static const dur = Duration(milliseconds: 300);

  // Shadow (light mode only)
  static const shadow = [
    BoxShadow(blurRadius: 10, offset: Offset(0, 2), color: Colors.black12),
  ];

  static BorderRadius get cardRadius => BorderRadius.circular(rCard);
  static BorderRadius get sheetRadius =>
      const BorderRadius.vertical(top: Radius.circular(rSheet));
}
