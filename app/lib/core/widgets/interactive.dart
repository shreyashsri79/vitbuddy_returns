import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/design.dart';

/// Upvote/downvote with scale-pop + light haptic — spec 07 §4.
class VoteButton extends StatefulWidget {
  const VoteButton({
    super.key,
    required this.icon,
    required this.active,
    required this.onTap,
    this.activeColor,
  });

  final IconData icon;
  final bool active;
  final VoidCallback onTap;
  final Color? activeColor;

  @override
  State<VoteButton> createState() => _VoteButtonState();
}

class _VoteButtonState extends State<VoteButton> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: Ds.dur, lowerBound: 1.0, upperBound: 1.25);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  void _handleTap() {
    HapticFeedback.lightImpact();
    _c.forward().then((_) => _c.reverse());
    widget.onTap();
  }

  @override
  Widget build(BuildContext context) {
    final color = widget.active
        ? (widget.activeColor ?? Theme.of(context).colorScheme.primary)
        : Theme.of(context).colorScheme.onSurfaceVariant;
    return ScaleTransition(
      scale: CurvedAnimation(parent: _c, curve: Ds.curve),
      child: IconButton(
        visualDensity: VisualDensity.compact,
        icon: Icon(widget.icon, size: 20, color: color),
        onPressed: _handleTap,
      ),
    );
  }
}

/// Card that scales to 0.97 while pressed — spec 07 §4.
class PressableCard extends StatefulWidget {
  const PressableCard({super.key, required this.child, this.onTap, this.color});

  final Widget child;
  final VoidCallback? onTap;
  final Color? color;

  @override
  State<PressableCard> createState() => _PressableCardState();
}

class _PressableCardState extends State<PressableCard> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTapDown: widget.onTap == null ? null : (_) => setState(() => _pressed = true),
      onTapCancel: () => setState(() => _pressed = false),
      onTapUp: (_) => setState(() => _pressed = false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: _pressed ? 0.97 : 1.0,
        duration: Ds.dur,
        curve: Ds.curve,
        child: Card(color: widget.color, child: widget.child),
      ),
    );
  }
}

/// Minimal animated empty state (pulsing tonal icon) — Lottie-free v1, spec 07 §4.
class AnimatedEmptyState extends StatefulWidget {
  const AnimatedEmptyState({super.key, required this.icon, required this.message, this.action});

  final IconData icon;
  final String message;
  final Widget? action;

  @override
  State<AnimatedEmptyState> createState() => _AnimatedEmptyStateState();
}

class _AnimatedEmptyStateState extends State<AnimatedEmptyState>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1600),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ScaleTransition(
            scale: Tween(begin: 0.92, end: 1.06)
                .animate(CurvedAnimation(parent: _c, curve: Curves.easeInOut)),
            child: Container(
              padding: const EdgeInsets.all(20),
              decoration:
                  BoxDecoration(color: scheme.primaryContainer, shape: BoxShape.circle),
              child: Icon(widget.icon, size: 36, color: scheme.onPrimaryContainer),
            ),
          ),
          const SizedBox(height: Ds.sPage),
          Text(widget.message, style: TextStyle(color: scheme.onSurfaceVariant)),
          if (widget.action != null) ...[const SizedBox(height: Ds.sInner), widget.action!],
        ],
      ),
    );
  }
}

/// App bar + Groww-style underline TabBar + swipeable TabBarView — spec 07 §5.3.
class NestedTabScaffold extends StatelessWidget {
  const NestedTabScaffold({
    super.key,
    required this.title,
    required this.tabs,
    required this.children,
    this.actions,
    this.floatingActionButton,
  });

  final String title;
  final List<String> tabs;
  final List<Widget> children;
  final List<Widget>? actions;
  final Widget? floatingActionButton;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: tabs.length,
      child: Scaffold(
        appBar: AppBar(
          title: Text(title),
          actions: actions,
          bottom: TabBar(
            isScrollable: tabs.length > 4,
            tabAlignment: tabs.length > 4 ? TabAlignment.start : TabAlignment.fill,
            tabs: [for (final t in tabs) Tab(text: t)],
          ),
        ),
        floatingActionButton: floatingActionButton,
        body: TabBarView(children: children),
      ),
    );
  }
}
