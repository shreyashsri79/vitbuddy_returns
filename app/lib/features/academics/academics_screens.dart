// Academics providers + Timetable/Attendance tab bodies (Academia shell).
// Grades/Resources/FFCS tabs live in features/academia/academia_shell.dart.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/design.dart';
import '../../core/widgets/common.dart';
import '../../core/widgets/interactive.dart';
import '../../data/api/providers.dart';
import '../../data/models/academics.dart';

final slotMeetingsProvider = FutureProvider<List<SlotMeeting>>(
    (ref) => ref.watch(academicsApiProvider).getSlotMeetings());

final coursesProvider = FutureProvider<List<UserCourse>>(
    (ref) => ref.watch(academicsApiProvider).getCourses());

final attendanceProvider = FutureProvider.autoDispose<List<AttendanceSummary>>(
    (ref) => ref.watch(academicsApiProvider).getAttendanceSummaries());

final marksProvider = FutureProvider.autoDispose<List<CourseMarks>>(
    (ref) => ref.watch(academicsApiProvider).getMarks());

final gpaProvider = FutureProvider.autoDispose<List<SemesterRecord>>(
    (ref) => ref.watch(academicsApiProvider).getSemesterRecords());

Color _hex(String hex) => Color(int.parse(hex.replaceFirst('#', '0xFF')));

class TimetableTab extends ConsumerStatefulWidget {
  const TimetableTab({super.key});

  @override
  ConsumerState<TimetableTab> createState() => _TimetableTabState();
}

class _TimetableTabState extends ConsumerState<TimetableTab> {
  late int _day = DateTime.now().weekday.clamp(1, 5);

  static const _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

  @override
  Widget build(BuildContext context) {
    final meetings = ref.watch(slotMeetingsProvider);
    final courses = ref.watch(coursesProvider);

    return AsyncView(
      value: meetings,
      onRetry: () => ref.invalidate(slotMeetingsProvider),
      builder: (slots) => AsyncView(
        value: courses,
        onRetry: () => ref.invalidate(coursesProvider),
        builder: (myCourses) {
          final bySlot = <String, UserCourse>{};
          for (final c in myCourses) {
            for (final code in c.slotCodes) {
              bySlot[code] = c;
            }
          }
          final today = slots
              .where((m) => m.dayOfWeek == _day && bySlot.containsKey(m.code))
              .toList()
            ..sort((a, b) => a.startsAt.compareTo(b.startsAt));

          return Column(
            children: [
              Padding(
                padding: const EdgeInsets.all(Ds.sInner),
                child: SegmentedButton<int>(
                  segments: [
                    for (var d = 1; d <= 5; d++)
                      ButtonSegment(value: d, label: Text(_days[d - 1])),
                  ],
                  selected: {_day},
                  onSelectionChanged: (s) => setState(() => _day = s.first),
                  showSelectedIcon: false,
                ),
              ),
              Expanded(
                child: today.isEmpty
                    ? const AnimatedEmptyState(
                        icon: Icons.free_breakfast, message: 'No classes — enjoy!')
                    : ListView.separated(
                        padding: const EdgeInsets.all(Ds.sPage),
                        itemCount: today.length,
                        separatorBuilder: (_, __) => const SizedBox(height: Ds.sTight),
                        itemBuilder: (context, i) {
                          final m = today[i];
                          final c = bySlot[m.code]!;
                          return Card(
                            child: ListTile(
                              leading: Container(
                                width: 6,
                                height: 44,
                                decoration: BoxDecoration(
                                  color: _hex(c.colorHex),
                                  borderRadius: BorderRadius.circular(3),
                                ),
                              ),
                              title: Text('${c.courseCode} · ${c.courseTitle}'),
                              subtitle: Text(
                                  '${m.startsAt} – ${m.endsAt} · ${m.code}${m.isLab ? ' · Lab' : ''}${c.facultyName != null ? ' · ${c.facultyName}' : ''}'),
                            ),
                          );
                        },
                      ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class AttendanceTab extends ConsumerWidget {
  const AttendanceTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final summaries = ref.watch(attendanceProvider);
    return AsyncView(
      value: summaries,
      onRetry: () => ref.invalidate(attendanceProvider),
      builder: (list) => ListView.separated(
        padding: const EdgeInsets.all(Ds.sPage),
        itemCount: list.length,
        separatorBuilder: (_, __) => const SizedBox(height: Ds.sTight),
        itemBuilder: (context, i) => _AttendanceCard(s: list[i]),
      ),
    );
  }
}

class _AttendanceCard extends ConsumerWidget {
  const _AttendanceCard({required this.s});

  final AttendanceSummary s;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final safe = s.percentage >= 75;
    final color = safe ? Colors.green : Colors.red;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(Ds.sPage),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${s.courseCode} · ${s.courseTitle}',
                          style: Theme.of(context).textTheme.titleSmall),
                      Text('${s.attended}/${s.total} classes'),
                    ],
                  ),
                ),
                Text('${s.percentage.toStringAsFixed(1)}%',
                    style: Theme.of(context)
                        .textTheme
                        .titleLarge
                        ?.copyWith(color: color, fontWeight: FontWeight.bold)),
              ],
            ),
            const SizedBox(height: Ds.sTight),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: TweenAnimationBuilder<double>(
                tween: Tween(begin: 0, end: s.percentage / 100),
                duration: Ds.dur,
                curve: Ds.curve,
                builder: (context, v, _) =>
                    LinearProgressIndicator(value: v, color: color, minHeight: 6),
              ),
            ),
            const SizedBox(height: Ds.sTight),
            Row(
              children: [
                Expanded(
                  child: Text(
                    safe
                        ? '✅ Can safely skip ${s.canSkip} more ${s.canSkip == 1 ? 'class' : 'classes'}'
                        : '⚠️ Must attend next ${s.mustAttend} ${s.mustAttend == 1 ? 'class' : 'classes'}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
                TextButton(
                  onPressed: () => _log(context, ref, present: true),
                  child: const Text('+ Present'),
                ),
                TextButton(
                  onPressed: () => _log(context, ref, present: false),
                  child: const Text('+ Absent'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _log(BuildContext context, WidgetRef ref, {required bool present}) async {
    HapticFeedback.lightImpact();
    try {
      await ref.read(academicsApiProvider).logAttendance(s.courseId, present: present);
      ref.invalidate(attendanceProvider);
    } catch (e) {
      if (context.mounted) showSnack(context, e.toString());
    }
  }
}
