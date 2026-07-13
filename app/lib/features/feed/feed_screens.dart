// Announcements + Community tab bodies (embedded in the Social shell)
// plus pushed routes: post detail, new post.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/design.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/common.dart';
import '../../core/widgets/interactive.dart';
import '../../data/api/providers.dart';
import '../../data/models/feed.dart';

final announcementsProvider = FutureProvider.autoDispose
    .family<List<Announcement>, AnnouncementCategory?>(
        (ref, category) => ref.watch(feedApiProvider).listAnnouncements(category: category));

final postsProvider = FutureProvider.autoDispose.family<List<Post>, PostType?>(
    (ref, type) => ref.watch(feedApiProvider).listPosts(type: type));

final commentsProvider = FutureProvider.autoDispose.family<List<Comment>, String>(
    (ref, postId) => ref.watch(feedApiProvider).listComments(postId));

class AnnouncementsTab extends ConsumerStatefulWidget {
  const AnnouncementsTab({super.key});

  @override
  ConsumerState<AnnouncementsTab> createState() => _AnnouncementsTabState();
}

class _AnnouncementsTabState extends ConsumerState<AnnouncementsTab> {
  AnnouncementCategory? _filter;

  @override
  Widget build(BuildContext context) {
    final items = ref.watch(announcementsProvider(_filter));
    return Column(
      children: [
        SizedBox(
          height: 52,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: Ds.sPage, vertical: Ds.sTight),
            children: [
              FilterChip(
                label: const Text('All'),
                selected: _filter == null,
                onSelected: (_) => setState(() => _filter = null),
              ),
              for (final c in AnnouncementCategory.values)
                Padding(
                  padding: const EdgeInsets.only(left: Ds.sTight),
                  child: FilterChip(
                    label: Text(c.label),
                    selected: _filter == c,
                    onSelected: (_) => setState(() => _filter = c),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: AsyncView(
            value: items,
            onRetry: () => ref.invalidate(announcementsProvider(_filter)),
            builder: (list) => list.isEmpty
                ? const AnimatedEmptyState(icon: Icons.campaign, message: 'Nothing here yet')
                : RefreshIndicator(
                    onRefresh: () => ref.refresh(announcementsProvider(_filter).future),
                    child: ListView.separated(
                      padding: const EdgeInsets.all(Ds.sPage),
                      itemCount: list.length,
                      separatorBuilder: (_, __) => const SizedBox(height: Ds.sInner),
                      itemBuilder: (context, i) => _AnnouncementCard(
                          a: list[i],
                          onChanged: () => ref.invalidate(announcementsProvider(_filter))),
                    ),
                  ),
          ),
        ),
      ],
    );
  }
}

class _AnnouncementCard extends ConsumerWidget {
  const _AnnouncementCard({required this.a, required this.onChanged});

  final Announcement a;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(Ds.sPage),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(a.clubEmoji, style: const TextStyle(fontSize: 22)),
                const SizedBox(width: Ds.sTight),
                Expanded(child: Text(a.clubName, style: Theme.of(context).textTheme.labelLarge)),
                Text(timeAgo(a.createdAt), style: Theme.of(context).textTheme.bodySmall),
              ],
            ),
            const SizedBox(height: Ds.sTight),
            Text(a.title, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 4),
            Text(a.body),
            if (a.eventMode != EventMode.none && a.eventStartsAt != null) ...[
              const SizedBox(height: Ds.sTight),
              Text('📅 ${formatDateTime(a.eventStartsAt!)}${a.venue != null ? ' · ${a.venue}' : ''}',
                  style: TextStyle(color: scheme.primary)),
            ],
            const SizedBox(height: Ds.sTight),
            if (a.eventMode == EventMode.freeRegister)
              Row(
                children: [
                  Expanded(
                    child: Text(
                      a.seatLimit != null
                          ? '${a.registeredCount}/${a.seatLimit} registered'
                          : '${a.registeredCount} registered',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
                  FilledButton.tonal(
                    onPressed: a.myRegistered
                        ? null
                        : () async {
                            HapticFeedback.mediumImpact();
                            try {
                              await ref.read(feedApiProvider).registerForEvent(a.id);
                              onChanged();
                              if (context.mounted) showSnack(context, 'Registered ✓');
                            } catch (e) {
                              if (context.mounted) showSnack(context, e.toString());
                            }
                          },
                    child: Text(a.myRegistered ? 'Registered ✓' : 'Register'),
                  ),
                ],
              )
            else if (a.eventMode == EventMode.paidExternal)
              Row(
                children: [
                  if (a.pricePaise != null)
                    Expanded(
                        child: Text(formatPaise(a.pricePaise!),
                            style: Theme.of(context).textTheme.titleSmall)),
                  OutlinedButton.icon(
                    icon: const Icon(Icons.open_in_new, size: 16),
                    onPressed: () =>
                        showSnack(context, 'Opens external portal: ${a.externalPayUrl}'),
                    label: const Text('Pay via portal'),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}

class CommunityTab extends ConsumerStatefulWidget {
  const CommunityTab({super.key});

  @override
  ConsumerState<CommunityTab> createState() => _CommunityTabState();
}

class _CommunityTabState extends ConsumerState<CommunityTab> {
  PostType? _filter;

  @override
  Widget build(BuildContext context) {
    final posts = ref.watch(postsProvider(_filter));
    return Scaffold(
      floatingActionButton: FloatingActionButton(
        heroTag: 'newpost',
        onPressed: () => context.push('/feed/new-post'),
        child: const Icon(Icons.edit),
      ),
      body: Column(
        children: [
          SizedBox(
            height: 52,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: Ds.sPage, vertical: Ds.sTight),
              children: [
                FilterChip(
                  label: const Text('All'),
                  selected: _filter == null,
                  onSelected: (_) => setState(() => _filter = null),
                ),
                for (final t in PostType.values)
                  Padding(
                    padding: const EdgeInsets.only(left: Ds.sTight),
                    child: FilterChip(
                      label: Text(t.label),
                      selected: _filter == t,
                      onSelected: (_) => setState(() => _filter = t),
                    ),
                  ),
              ],
            ),
          ),
          Expanded(
            child: AsyncView(
              value: posts,
              onRetry: () => ref.invalidate(postsProvider(_filter)),
              builder: (list) => RefreshIndicator(
                onRefresh: () => ref.refresh(postsProvider(_filter).future),
                child: ListView.separated(
                  padding: const EdgeInsets.all(Ds.sPage),
                  itemCount: list.length,
                  separatorBuilder: (_, __) => const SizedBox(height: Ds.sInner),
                  itemBuilder: (context, i) => _PostCard(
                    post: list[i],
                    onChanged: () => ref.invalidate(postsProvider(_filter)),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _PostCard extends ConsumerWidget {
  const _PostCard({required this.post, required this.onChanged});

  final Post post;
  final VoidCallback onChanged;

  Future<void> _vote(WidgetRef ref, BuildContext context, int value) async {
    try {
      await ref.read(feedApiProvider).votePost(post.id, post.myVote == value ? 0 : value);
      onChanged();
    } catch (e) {
      if (context.mounted) showSnack(context, e.toString());
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final scheme = Theme.of(context).colorScheme;
    return PressableCard(
      onTap: () => context.push('/feed/post/${post.id}'),
      child: Padding(
        padding: const EdgeInsets.all(Ds.sPage),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Chip(
                  label: Text(post.type.label, style: const TextStyle(fontSize: 11)),
                  visualDensity: VisualDensity.compact,
                  padding: EdgeInsets.zero,
                ),
                if (post.slotCode != null) ...[
                  const SizedBox(width: 6),
                  Text(post.slotCode!,
                      style: TextStyle(color: scheme.primary, fontWeight: FontWeight.bold)),
                ],
                if (post.courseCode != null) ...[
                  const SizedBox(width: 6),
                  Text(post.courseCode!, style: Theme.of(context).textTheme.bodySmall),
                ],
                const Spacer(),
                Text(timeAgo(post.createdAt), style: Theme.of(context).textTheme.bodySmall),
              ],
            ),
            const SizedBox(height: Ds.sTight),
            Text(post.title, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 4),
            Text(post.body, maxLines: 3, overflow: TextOverflow.ellipsis),
            const SizedBox(height: Ds.sTight),
            Row(
              children: [
                Expanded(child: AuthorChip(author: post.author)),
                VoteButton(
                  icon: Icons.arrow_upward,
                  active: post.myVote == 1,
                  onTap: () => _vote(ref, context, 1),
                ),
                Text('${post.score}'),
                VoteButton(
                  icon: Icons.arrow_downward,
                  active: post.myVote == -1,
                  activeColor: scheme.error,
                  onTap: () => _vote(ref, context, -1),
                ),
                const SizedBox(width: Ds.sTight),
                const Icon(Icons.mode_comment_outlined, size: 16),
                const SizedBox(width: 4),
                Text('${post.commentCount}'),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class PostDetailScreen extends ConsumerWidget {
  const PostDetailScreen({super.key, required this.postId});

  final String postId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final posts = ref.watch(postsProvider(null));
    final comments = ref.watch(commentsProvider(postId));
    final controller = TextEditingController();

    return Scaffold(
      appBar: AppBar(title: const Text('Post')),
      body: AsyncView(
        value: posts,
        onRetry: () => ref.invalidate(postsProvider(null)),
        builder: (list) {
          final post = list.where((p) => p.id == postId).firstOrNull;
          if (post == null) {
            return const AnimatedEmptyState(
                icon: Icons.error_outline, message: 'Post not found');
          }
          return ListView(
            padding: const EdgeInsets.all(Ds.sPage),
            children: [
              Text(post.title, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 6),
              AuthorChip(author: post.author, suffix: timeAgo(post.createdAt)),
              const SizedBox(height: Ds.sInner),
              Text(post.body),
              const Divider(height: 32),
              const SectionHeader('Comments'),
              comments.when(
                loading: () => const Center(
                    child: Padding(
                        padding: EdgeInsets.all(16), child: CircularProgressIndicator())),
                error: (e, _) => Text(e.toString()),
                data: (cs) => Column(
                  children: [
                    if (cs.isEmpty)
                      const Padding(
                          padding: EdgeInsets.all(16), child: Text('No comments yet')),
                    for (final c in cs)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(c.body),
                        subtitle: AuthorChip(author: c.author, suffix: timeAgo(c.createdAt)),
                      ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(Ds.sPage, Ds.sTight, Ds.sPage, Ds.sInner),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: controller,
                  decoration: const InputDecoration(
                      hintText: 'Add a comment (posts with your real name)'),
                ),
              ),
              const SizedBox(width: Ds.sTight),
              IconButton.filled(
                icon: const Icon(Icons.send),
                onPressed: () async {
                  final text = controller.text.trim();
                  if (text.isEmpty) return;
                  await ref.read(feedApiProvider).addComment(postId, text);
                  controller.clear();
                  ref.invalidate(commentsProvider(postId));
                  ref.invalidate(postsProvider(null));
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class NewPostScreen extends ConsumerStatefulWidget {
  const NewPostScreen({super.key});

  @override
  ConsumerState<NewPostScreen> createState() => _NewPostScreenState();
}

class _NewPostScreenState extends ConsumerState<NewPostScreen> {
  final _title = TextEditingController();
  final _body = TextEditingController();
  final _course = TextEditingController();
  final _slot = TextEditingController();
  PostType _type = PostType.general;
  bool _busy = false;

  Future<void> _submit() async {
    if (_title.text.trim().isEmpty || _body.text.trim().isEmpty) {
      showSnack(context, 'Title and body are required');
      return;
    }
    setState(() => _busy = true);
    try {
      await ref.read(feedApiProvider).createPost(
            type: _type,
            title: _title.text.trim(),
            body: _body.text.trim(),
            courseCode: _course.text.trim().isEmpty ? null : _course.text.trim().toUpperCase(),
            slotCode: _slot.text.trim().isEmpty ? null : _slot.text.trim().toUpperCase(),
          );
      if (mounted) context.pop();
    } catch (e) {
      if (mounted) showSnack(context, e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('New post')),
      body: ListView(
        padding: const EdgeInsets.all(Ds.sPage),
        children: [
          SegmentedButton<PostType>(
            segments: [
              for (final t in PostType.values) ButtonSegment(value: t, label: Text(t.label))
            ],
            selected: {_type},
            onSelectionChanged: (s) => setState(() => _type = s.first),
          ),
          const SizedBox(height: Ds.sPage),
          TextField(controller: _title, decoration: const InputDecoration(labelText: 'Title')),
          const SizedBox(height: Ds.sInner),
          TextField(
              controller: _body,
              decoration: const InputDecoration(labelText: 'Body'),
              maxLines: 5),
          if (_type != PostType.general) ...[
            const SizedBox(height: Ds.sInner),
            Row(
              children: [
                Expanded(
                    child: TextField(
                        controller: _course,
                        decoration: const InputDecoration(
                            labelText: 'Course code', hintText: 'CSE4001'))),
                const SizedBox(width: Ds.sInner),
                Expanded(
                    child: TextField(
                        controller: _slot,
                        decoration: const InputDecoration(
                            labelText: 'Slot', hintText: 'A1 / L31+L32'))),
              ],
            ),
          ],
          const SizedBox(height: Ds.sPage),
          Text('Posted under your real name and registration number.',
              style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: Ds.sInner),
          FilledButton(
            onPressed: _busy ? null : _submit,
            child: _busy
                ? const SizedBox.square(
                    dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                : const Text('Post'),
          ),
        ],
      ),
    );
  }
}
