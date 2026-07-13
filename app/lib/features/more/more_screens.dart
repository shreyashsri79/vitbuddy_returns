// Campus services: providers + standalone pushed screens (Faculty, Lost & Found)
// + the Gatepass tab body used by the Hostel & Food shell.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/session_provider.dart';
import '../../core/theme/design.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/common.dart';
import '../../core/widgets/interactive.dart';
import '../../data/api/providers.dart';
import '../../data/models/services.dart';

final messProvider = FutureProvider.autoDispose<List<MessMeal>>(
    (ref) => ref.watch(servicesApiProvider).getMessMenu(DateTime.now()));

final facultyProvider = FutureProvider.autoDispose.family<List<Faculty>, String>(
    (ref, q) => ref.watch(servicesApiProvider).listFaculty(query: q));

final cabTripsProvider = FutureProvider.autoDispose<List<CabTrip>>(
    (ref) => ref.watch(servicesApiProvider).listCabTrips());

final listingsProvider = FutureProvider.autoDispose.family<List<Listing>, ListingCategory?>(
    (ref, c) => ref.watch(servicesApiProvider).listListings(category: c));

final lostFoundProvider = FutureProvider.autoDispose.family<List<LostFoundItem>, LostFoundKind?>(
    (ref, k) => ref.watch(servicesApiProvider).listLostFound(kind: k));

class FacultyScreen extends ConsumerStatefulWidget {
  const FacultyScreen({super.key});

  @override
  ConsumerState<FacultyScreen> createState() => _FacultyScreenState();
}

class _FacultyScreenState extends ConsumerState<FacultyScreen> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final faculty = ref.watch(facultyProvider(_query));
    return Scaffold(
      appBar: AppBar(title: const Text('Faculty Hub')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(Ds.sPage),
            child: TextField(
              decoration: const InputDecoration(
                  hintText: 'Search faculty…', prefixIcon: Icon(Icons.search)),
              onChanged: (v) => setState(() => _query = v),
            ),
          ),
          Expanded(
            child: AsyncView(
              value: faculty,
              onRetry: () => ref.invalidate(facultyProvider(_query)),
              builder: (list) => list.isEmpty
                  ? const AnimatedEmptyState(icon: Icons.person_search, message: 'No matches')
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(Ds.sPage, 0, Ds.sPage, Ds.sPage),
                      itemCount: list.length,
                      separatorBuilder: (_, __) => const SizedBox(height: Ds.sTight),
                      itemBuilder: (context, i) {
                        final f = list[i];
                        return Card(
                          child: Padding(
                            padding: const EdgeInsets.all(Ds.sPage),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(f.name, style: Theme.of(context).textTheme.titleMedium),
                                Text('${f.school} · Cabin ${f.cabin}'),
                                const SizedBox(height: Ds.sTight),
                                Wrap(
                                  spacing: Ds.sTight,
                                  runSpacing: 6,
                                  children: [
                                    Chip(label: Text('Teaching ${f.teachingAvg.toStringAsFixed(1)}★')),
                                    Chip(label: Text('Grading ${f.gradingAvg.toStringAsFixed(1)}★')),
                                    Chip(label: Text('Strictness ${f.strictnessAvg.toStringAsFixed(1)}★')),
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text('${f.reviewCount} verified student reviews',
                                    style: Theme.of(context).textTheme.bodySmall),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

class LostFoundScreen extends ConsumerStatefulWidget {
  const LostFoundScreen({super.key});

  @override
  ConsumerState<LostFoundScreen> createState() => _LostFoundScreenState();
}

class _LostFoundScreenState extends ConsumerState<LostFoundScreen> {
  LostFoundKind? _filter;

  @override
  Widget build(BuildContext context) {
    final items = ref.watch(lostFoundProvider(_filter));
    return Scaffold(
      appBar: AppBar(title: const Text('Lost & Found')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(Ds.sInner),
            child: SegmentedButton<LostFoundKind?>(
              segments: const [
                ButtonSegment(value: null, label: Text('All')),
                ButtonSegment(value: LostFoundKind.lost, label: Text('Lost')),
                ButtonSegment(value: LostFoundKind.found, label: Text('Found')),
              ],
              selected: {_filter},
              onSelectionChanged: (s) => setState(() => _filter = s.first),
            ),
          ),
          Expanded(
            child: AsyncView(
              value: items,
              onRetry: () => ref.invalidate(lostFoundProvider(_filter)),
              builder: (list) => list.isEmpty
                  ? const AnimatedEmptyState(icon: Icons.search, message: 'Nothing reported')
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(Ds.sPage, 0, Ds.sPage, Ds.sPage),
                      itemCount: list.length,
                      separatorBuilder: (_, __) => const SizedBox(height: Ds.sTight),
                      itemBuilder: (context, i) {
                        final it = list[i];
                        final isLost = it.kind == LostFoundKind.lost;
                        return Card(
                          child: ListTile(
                            leading: Icon(
                                isLost ? Icons.help_outline : Icons.check_circle_outline,
                                color: isLost ? Colors.orange : Colors.green),
                            title: Text(it.title),
                            subtitle: Text(
                                '${isLost ? 'Lost' : 'Found'} · ${it.locationTag} · ${timeAgo(it.createdAt)}\n${it.reporter.display}'),
                            isThreeLine: true,
                          ),
                        );
                      },
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Gatepass reason generator — tab body in Hostel & Food (spec 07 §2D).
class GatepassTab extends ConsumerStatefulWidget {
  const GatepassTab({super.key});

  @override
  ConsumerState<GatepassTab> createState() => _GatepassTabState();
}

class _GatepassTabState extends ConsumerState<GatepassTab> {
  final _destination = TextEditingController();
  String _category = 'home_visit';
  DateTime _from = DateTime.now().add(const Duration(days: 1));
  DateTime _to = DateTime.now().add(const Duration(days: 3));
  String? _generated;

  static const _categories = {
    'home_visit': 'Home visit',
    'medical': 'Medical',
    'family_function': 'Family function',
    'internship_interview': 'Internship / Interview',
  };

  void _generate() {
    final session = ref.read(sessionProvider).valueOrNull;
    if (session == null) return;
    final name = session.user.fullName;
    final reg = session.user.regNo;
    final dest = _destination.text.trim().isEmpty ? 'my hometown' : _destination.text.trim();
    final fromS = formatDay(_from);
    final toS = formatDay(_to);
    final reason = switch (_category) {
      'medical' =>
        'I, $name ($reg), respectfully request leave from $fromS to $toS to travel to $dest for a scheduled medical consultation and follow-up treatment. My parents are aware of this appointment and have consented to my travel. I will ensure all pending academic work is completed on my return.',
      'family_function' =>
        'I, $name ($reg), respectfully request leave from $fromS to $toS to attend an important family function at $dest. My parents have requested my presence for this occasion and are aware of my travel plans. I assure you my academic responsibilities will not be affected.',
      'internship_interview' =>
        'I, $name ($reg), respectfully request leave from $fromS to $toS to attend an internship interview at $dest. This opportunity is important for my professional development, and I will share supporting documentation if required. I will keep up with all coursework during my absence.',
      _ =>
        'I, $name ($reg), respectfully request leave from $fromS to $toS to visit my family at $dest. My parents are aware of my travel plans and have consented to this visit. I will return to campus on time and ensure my attendance and coursework remain unaffected.',
    };
    setState(() => _generated = reason);
  }

  Future<void> _pickDate({required bool from}) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: from ? _from : _to,
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 180)),
    );
    if (picked != null) {
      setState(() {
        if (from) {
          _from = picked;
          if (_to.isBefore(_from)) _to = _from;
        } else {
          _to = picked;
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(Ds.sPage),
      children: [
        DropdownButtonFormField<String>(
          initialValue: _category,
          decoration: const InputDecoration(labelText: 'Reason category'),
          items: [
            for (final e in _categories.entries)
              DropdownMenuItem(value: e.key, child: Text(e.value)),
          ],
          onChanged: (v) => setState(() => _category = v!),
        ),
        const SizedBox(height: Ds.sInner),
        TextField(
          controller: _destination,
          decoration: const InputDecoration(labelText: 'Destination', hintText: 'Chennai'),
        ),
        const SizedBox(height: Ds.sInner),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: () => _pickDate(from: true),
                child: Text('From: ${formatDay(_from)}'),
              ),
            ),
            const SizedBox(width: Ds.sInner),
            Expanded(
              child: OutlinedButton(
                onPressed: () => _pickDate(from: false),
                child: Text('To: ${formatDay(_to)}'),
              ),
            ),
          ],
        ),
        const SizedBox(height: Ds.sPage),
        FilledButton(onPressed: _generate, child: const Text('Generate formal reason')),
        if (_generated != null) ...[
          const SizedBox(height: Ds.sPage),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(Ds.sPage),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(_generated!),
                  const SizedBox(height: Ds.sTight),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      icon: const Icon(Icons.copy, size: 16),
                      label: const Text('Copy'),
                      onPressed: () async {
                        await Clipboard.setData(ClipboardData(text: _generated!));
                        if (context.mounted) showSnack(context, 'Copied to clipboard');
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }
}
