import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/design.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/common.dart';
import '../../core/widgets/interactive.dart';
import '../../data/api/providers.dart';
import '../../data/models/academics.dart';
import '../academics/academics_screens.dart';

final materialsProvider = FutureProvider.autoDispose<List<ResourceMaterial>>(
    (ref) => ref.watch(academicsApiProvider).getMaterials());

final swapsProvider = FutureProvider.autoDispose<List<FfcsSwap>>(
    (ref) => ref.watch(academicsApiProvider).getSwaps());

class AcademiaShell extends StatelessWidget {
  const AcademiaShell({super.key});

  @override
  Widget build(BuildContext context) {
    return const NestedTabScaffold(
      title: 'Academia',
      tabs: ['Timetable', 'Attendance', 'Grades', 'Resources', 'FFCS Swap'],
      children: [
        TimetableTab(),
        AttendanceTab(),
        GradesTab(),
        ResourcesTab(),
        FfcsSwapTab(),
      ],
    );
  }
}

/// Marks + target calculator + CGPA hero + what-if — one scroll (spec 07 §2C).
class GradesTab extends ConsumerStatefulWidget {
  const GradesTab({super.key});

  @override
  ConsumerState<GradesTab> createState() => _GradesTabState();
}

class _GradesTabState extends ConsumerState<GradesTab> {
  double _whatIfSgpa = 9.0;
  int _whatIfCredits = 24;

  static const _grades = {'S': 90.0, 'A': 80.0, 'B': 70.0};

  @override
  Widget build(BuildContext context) {
    final marks = ref.watch(marksProvider);
    final records = ref.watch(gpaProvider);
    final scheme = Theme.of(context).colorScheme;

    return AsyncView(
      value: marks,
      onRetry: () => ref.invalidate(marksProvider),
      builder: (marksList) {
        final recs = records.valueOrNull ?? const <SemesterRecord>[];
        final cgpa = cgpaOf(recs);
        final projected = cgpaOf([
          ...recs,
          SemesterRecord(
              semesterIndex: recs.length + 1, sgpa: _whatIfSgpa, credits: _whatIfCredits),
        ]);

        return ListView(
          padding: const EdgeInsets.all(Ds.sPage),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    Column(
                      children: [
                        Text('CGPA', style: Theme.of(context).textTheme.labelMedium),
                        Text(cgpa.toStringAsFixed(2),
                            style: Theme.of(context).textTheme.displaySmall?.copyWith(
                                color: scheme.primary, fontWeight: FontWeight.bold)),
                      ],
                    ),
                    Column(
                      children: [
                        Text('Semesters', style: Theme.of(context).textTheme.labelMedium),
                        Text('${recs.length}',
                            style: Theme.of(context).textTheme.displaySmall),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SectionHeader('Course marks & targets'),
            for (final cm in marksList)
              Padding(
                padding: const EdgeInsets.only(bottom: Ds.sTight),
                child: Card(
                  child: ExpansionTile(
                    shape: const RoundedRectangleBorder(),
                    title: Text(cm.courseCode),
                    subtitle: Text(
                        'Earned ${cm.earned.toStringAsFixed(1)} / ${(100 - cm.remainingWeight).toStringAsFixed(0)} weighted'),
                    children: [
                      for (final e in cm.entries)
                        ListTile(
                          dense: true,
                          title: Text(e.component),
                          subtitle: Text('weight ${e.weightPct.toStringAsFixed(0)}%'),
                          trailing: Text(
                            e.scored == null
                                ? 'pending'
                                : '${e.scored!.toStringAsFixed(1)}/${e.maxMarks.toStringAsFixed(0)}',
                            style: TextStyle(
                                fontStyle: e.scored == null ? FontStyle.italic : null),
                          ),
                        ),
                      if (cm.remainingWeight > 0)
                        Padding(
                          padding: const EdgeInsets.all(Ds.sPage),
                          child: Wrap(
                            spacing: Ds.sTight,
                            runSpacing: 6,
                            children: [
                              for (final g in _grades.entries)
                                Builder(builder: (context) {
                                  final req = cm.requiredFor(g.value);
                                  final ok = req != null && req <= 100;
                                  return Chip(
                                    label: Text(ok
                                        ? '${g.key} needs ${req.toStringAsFixed(0)}% in remaining'
                                        : '${g.key} out of reach'),
                                    backgroundColor:
                                        ok ? null : scheme.errorContainer,
                                  );
                                }),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            const SectionHeader('What-if simulator'),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(Ds.sPage),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                        'If next semester SGPA = ${_whatIfSgpa.toStringAsFixed(1)} ($_whatIfCredits credits)'),
                    Slider(
                      value: _whatIfSgpa,
                      min: 4,
                      max: 10,
                      divisions: 60,
                      label: _whatIfSgpa.toStringAsFixed(1),
                      onChanged: (v) => setState(() => _whatIfSgpa = v),
                    ),
                    Slider(
                      value: _whatIfCredits.toDouble(),
                      min: 12,
                      max: 30,
                      divisions: 18,
                      label: '$_whatIfCredits credits',
                      onChanged: (v) => setState(() => _whatIfCredits = v.round()),
                    ),
                    Center(
                      child: Text(
                        'Projected CGPA: ${projected.toStringAsFixed(2)}',
                        style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            color: projected >= cgpa ? Colors.green : Colors.red),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

class ResourcesTab extends ConsumerWidget {
  const ResourcesTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final materials = ref.watch(materialsProvider);
    final scheme = Theme.of(context).colorScheme;
    return AsyncView(
      value: materials,
      onRetry: () => ref.invalidate(materialsProvider),
      builder: (list) {
        final byCourse = <String, List<ResourceMaterial>>{};
        for (final m in list) {
          byCourse.putIfAbsent(m.courseCode, () => []).add(m);
        }
        return ListView(
          padding: const EdgeInsets.all(Ds.sPage),
          children: [
            for (final e in byCourse.entries) ...[
              SectionHeader(e.key),
              for (final m in e.value)
                Padding(
                  padding: const EdgeInsets.only(bottom: Ds.sTight),
                  child: PressableCard(
                    onTap: () => showSnack(
                        context,
                        m.isPaid
                            ? 'Purchases & secure viewer land with backend'
                            : 'Download lands with backend'),
                    child: Padding(
                      padding: const EdgeInsets.all(Ds.sInner),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(
                                  color: scheme.secondaryContainer,
                                  borderRadius: BorderRadius.circular(Ds.rButton),
                                ),
                                child: Text(m.category.label,
                                    style: TextStyle(
                                        fontSize: 11,
                                        color: scheme.onSecondaryContainer)),
                              ),
                              if (m.facultyTag != null) ...[
                                const SizedBox(width: Ds.sTight),
                                Text(m.facultyTag!,
                                    style: Theme.of(context).textTheme.bodySmall),
                              ],
                              const Spacer(),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(
                                  color: m.isPaid
                                      ? scheme.primary
                                      : scheme.surfaceContainerHighest,
                                  borderRadius: BorderRadius.circular(Ds.rButton),
                                ),
                                child: Text(
                                  m.isPaid ? formatPaise(m.pricePaise!) : 'FREE',
                                  style: TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w600,
                                      color: m.isPaid
                                          ? scheme.onPrimary
                                          : scheme.onSurfaceVariant),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: Ds.sTight),
                          Text(m.title, style: Theme.of(context).textTheme.titleSmall),
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              Expanded(child: AuthorChip(author: m.uploader)),
                              Icon(Icons.arrow_upward, size: 14, color: scheme.primary),
                              const SizedBox(width: 2),
                              Text('${m.score}',
                                  style: Theme.of(context).textTheme.bodySmall),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ],
        );
      },
    );
  }
}

class FfcsSwapTab extends ConsumerWidget {
  const FfcsSwapTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final swaps = ref.watch(swapsProvider);
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      floatingActionButton: FloatingActionButton(
        heroTag: 'newswap',
        onPressed: () => _showCreateSheet(context, ref),
        child: const Icon(Icons.swap_horiz),
      ),
      body: AsyncView(
        value: swaps,
        onRetry: () => ref.invalidate(swapsProvider),
        builder: (list) => list.isEmpty
            ? const AnimatedEmptyState(
                icon: Icons.swap_horiz, message: 'No swap requests yet')
            : ListView.separated(
                padding: const EdgeInsets.all(Ds.sPage),
                itemCount: list.length,
                separatorBuilder: (_, __) => const SizedBox(height: Ds.sTight),
                itemBuilder: (context, i) {
                  final s = list[i];
                  return Card(
                    child: Padding(
                      padding: const EdgeInsets.all(Ds.sPage),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(s.courseCode,
                              style: Theme.of(context).textTheme.titleSmall),
                          const SizedBox(height: Ds.sTight),
                          Row(
                            children: [
                              _SlotChip(label: 'HAVE', slot: s.haveSlot, color: scheme.secondaryContainer, onColor: scheme.onSecondaryContainer),
                              Padding(
                                padding:
                                    const EdgeInsets.symmetric(horizontal: Ds.sInner),
                                child: Icon(Icons.arrow_forward, color: scheme.primary),
                              ),
                              _SlotChip(label: 'WANT', slot: s.wantSlot, color: scheme.primaryContainer, onColor: scheme.onPrimaryContainer),
                            ],
                          ),
                          if (s.note != null) ...[
                            const SizedBox(height: Ds.sTight),
                            Text(s.note!, style: Theme.of(context).textTheme.bodySmall),
                          ],
                          const SizedBox(height: Ds.sTight),
                          Row(
                            children: [
                              Expanded(
                                  child: AuthorChip(
                                      author: s.poster, suffix: timeAgo(s.createdAt))),
                              OutlinedButton(
                                onPressed: () => showSnack(
                                    context, 'In-app chat lands with backend'),
                                child: const Text('Contact'),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
      ),
    );
  }

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final course = TextEditingController();
    final have = TextEditingController();
    final want = TextEditingController();
    final note = TextEditingController();
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (sheetCtx) => Padding(
        padding: EdgeInsets.fromLTRB(
            Ds.sPage, 0, Ds.sPage, MediaQuery.of(sheetCtx).viewInsets.bottom + Ds.sPage),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Post a slot swap',
                style: Theme.of(sheetCtx).textTheme.titleLarge,
                textAlign: TextAlign.center),
            const SizedBox(height: Ds.sPage),
            TextField(
                controller: course,
                decoration:
                    const InputDecoration(labelText: 'Course code', hintText: 'CSE1007')),
            const SizedBox(height: Ds.sInner),
            Row(
              children: [
                Expanded(
                    child: TextField(
                        controller: have,
                        decoration: const InputDecoration(
                            labelText: 'Have slot', hintText: 'A1'))),
                const SizedBox(width: Ds.sInner),
                Expanded(
                    child: TextField(
                        controller: want,
                        decoration: const InputDecoration(
                            labelText: 'Want slot', hintText: 'B1'))),
              ],
            ),
            const SizedBox(height: Ds.sInner),
            TextField(
                controller: note,
                decoration: const InputDecoration(labelText: 'Note (optional)')),
            const SizedBox(height: Ds.sPage),
            FilledButton(
              onPressed: () async {
                if (course.text.trim().isEmpty ||
                    have.text.trim().isEmpty ||
                    want.text.trim().isEmpty) {
                  showSnack(sheetCtx, 'Course, have and want slots are required');
                  return;
                }
                await ref.read(academicsApiProvider).createSwap(
                      courseCode: course.text.trim().toUpperCase(),
                      haveSlot: have.text.trim().toUpperCase(),
                      wantSlot: want.text.trim().toUpperCase(),
                      note: note.text.trim().isEmpty ? null : note.text.trim(),
                    );
                ref.invalidate(swapsProvider);
                if (sheetCtx.mounted) Navigator.pop(sheetCtx);
              },
              child: const Text('Post swap'),
            ),
          ],
        ),
      ),
    );
  }
}

class _SlotChip extends StatelessWidget {
  const _SlotChip(
      {required this.label, required this.slot, required this.color, required this.onColor});

  final String label;
  final String slot;
  final Color color;
  final Color onColor;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: Ds.sTight),
        decoration: BoxDecoration(
            color: color, borderRadius: BorderRadius.circular(Ds.rButton)),
        child: Column(
          children: [
            Text(label,
                style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: onColor)),
            Text(slot,
                style: TextStyle(fontWeight: FontWeight.bold, color: onColor)),
          ],
        ),
      ),
    );
  }
}
