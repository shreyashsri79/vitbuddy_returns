// DEV-ONLY fake implementations of the API surfaces in apis.dart.
// Simulate ~350ms network latency so loading states stay visible/testable.
import '../../core/config/app_config.dart';
import '../api/apis.dart';
import '../models/academics.dart';
import '../models/feed.dart';
import '../models/food.dart';
import '../models/services.dart';
import '../models/user.dart';
import 'fake_store.dart';

Future<T> _net<T>(T Function() body) =>
    Future.delayed(const Duration(milliseconds: 350), body);

class FakeAuthApi implements AuthApi {
  FakeAuthApi(this.store);
  final FakeStore store;

  @override
  Future<void> register({
    required String email,
    required String password,
    required String fullName,
    required String regNo,
  }) =>
      _net(() {
        store.me = User(id: store.newId(), email: email, fullName: fullName, regNo: regNo);
      });

  @override
  Future<Session> verifyOtp({required String email, required String code}) => _net(() {
        if (code != AppConfig.fakeOtp) {
          throw const ApiException('OTP_INVALID', 'Wrong code. (Dev hint: it is 123456)');
        }
        return Session(user: store.me, gateSecretB64: store.gateSecretB64);
      });

  @override
  Future<Session> login({required String email, required String password}) => _net(() {
        // Fake mode: any credentials succeed; email becomes the account.
        final name = email.split('@').first.split('.').first;
        store.me = User(
          id: 'u-demo',
          email: email,
          fullName: name.isEmpty ? 'Demo User' : '${name[0].toUpperCase()}${name.substring(1)}',
          regNo: '22BCE10045',
        );
        return Session(user: store.me, gateSecretB64: store.gateSecretB64, profile: store.myProfile);
      });

  @override
  Future<StudentProfile> saveProfile(StudentProfile profile) => _net(() {
        store.myProfile = profile;
        return profile;
      });
}

class FakeFoodApi implements FoodApi {
  FakeFoodApi(this.store);
  final FakeStore store;

  @override
  Future<List<Vendor>> listVendors() => _net(() => List.of(store.vendors));

  @override
  Future<List<MenuCategory>> getMenu(String vendorId) =>
      _net(() => store.menus[vendorId] ?? const []);

  @override
  Future<Order> createOrder({
    required String vendorId,
    required List<CartLine> lines,
    String? pickupNote,
  }) =>
      _net(() {
        final unavailable = lines.where((l) => !l.item.isAvailable).toList();
        if (unavailable.isNotEmpty) {
          throw ApiException('OUT_OF_STOCK', '${unavailable.first.item.name} just went out of stock');
        }
        return store.createOrder(vendorId, lines, pickupNote);
      });

  @override
  Future<Order> getOrder(String orderId) => _net(() {
        final o = store.orders[orderId];
        if (o == null) throw const ApiException('NOT_FOUND', 'Order not found');
        return o;
      });

  @override
  Future<List<Order>> listOrders() => _net(
      () => store.orders.values.toList()..sort((a, b) => b.createdAt.compareTo(a.createdAt)));

  @override
  Future<Order> cancelOrder(String orderId) => _net(() {
        final o = store.orders[orderId];
        if (o == null) throw const ApiException('NOT_FOUND', 'Order not found');
        if (o.status != OrderStatus.placed && o.status != OrderStatus.accepted) {
          throw const ApiException('INVALID_STATE', 'Order can no longer be cancelled');
        }
        final cancelled = o.copyWith(status: OrderStatus.cancelled);
        store.orders[orderId] = cancelled;
        return cancelled;
      });
}

class FakeFeedApi implements FeedApi {
  FakeFeedApi(this.store);
  final FakeStore store;

  @override
  Future<List<Announcement>> listAnnouncements({AnnouncementCategory? category}) => _net(() =>
      store.announcements.where((a) => category == null || a.category == category).toList());

  @override
  Future<Announcement> registerForEvent(String announcementId) => _net(() {
        final i = store.announcements.indexWhere((a) => a.id == announcementId);
        if (i < 0) throw const ApiException('NOT_FOUND', 'Event not found');
        final a = store.announcements[i];
        if (a.myRegistered) throw const ApiException('CONFLICT', 'Already registered');
        final updated = a.copyWith(registeredCount: a.registeredCount + 1, myRegistered: true);
        store.announcements[i] = updated;
        return updated;
      });

  @override
  Future<List<Post>> listPosts({PostType? type}) =>
      _net(() => store.posts.where((p) => type == null || p.type == type).toList());

  @override
  Future<Post> createPost({
    required PostType type,
    required String title,
    required String body,
    String? courseCode,
    String? slotCode,
  }) =>
      _net(() {
        final post = Post(
          id: store.newId(),
          type: type,
          title: title,
          body: body,
          author: Author(fullName: store.me.fullName, regNo: store.me.regNo),
          createdAt: DateTime.now(),
          courseCode: courseCode,
          slotCode: slotCode,
        );
        store.posts.insert(0, post);
        return post;
      });

  @override
  Future<List<Comment>> listComments(String postId) =>
      _net(() => List.of(store.comments[postId] ?? const []));

  @override
  Future<Comment> addComment(String postId, String body) => _net(() {
        final c = Comment(
          id: store.newId(),
          body: body,
          author: Author(fullName: store.me.fullName, regNo: store.me.regNo),
          createdAt: DateTime.now(),
        );
        store.comments.putIfAbsent(postId, () => []).add(c);
        final i = store.posts.indexWhere((p) => p.id == postId);
        if (i >= 0) {
          store.posts[i] = store.posts[i].copyWith(commentCount: store.posts[i].commentCount + 1);
        }
        return c;
      });

  @override
  Future<Post> votePost(String postId, int value) => _net(() {
        final i = store.posts.indexWhere((p) => p.id == postId);
        if (i < 0) throw const ApiException('NOT_FOUND', 'Post not found');
        final p = store.posts[i];
        final updated = p.copyWith(score: p.score - p.myVote + value, myVote: value);
        store.posts[i] = updated;
        return updated;
      });
}

class FakeAcademicsApi implements AcademicsApi {
  FakeAcademicsApi(this.store);
  final FakeStore store;

  @override
  Future<List<SlotMeeting>> getSlotMeetings() => _net(() => List.of(store.slotMeetings));

  @override
  Future<List<UserCourse>> getCourses() => _net(() => List.of(store.courses));

  @override
  Future<List<AttendanceSummary>> getAttendanceSummaries() =>
      _net(() => store.attendance.values.toList());

  @override
  Future<AttendanceSummary> logAttendance(String courseId, {required bool present}) => _net(() {
        final s = store.attendance[courseId];
        if (s == null) throw const ApiException('NOT_FOUND', 'Course not found');
        final updated = s.copyWith(attended: s.attended + (present ? 1 : 0), total: s.total + 1);
        store.attendance[courseId] = updated;
        return updated;
      });

  @override
  Future<List<CourseMarks>> getMarks() => _net(() => List.of(store.marks));

  @override
  Future<List<SemesterRecord>> getSemesterRecords() =>
      _net(() => List.of(store.semesterRecords));

  @override
  Future<List<ResourceMaterial>> getMaterials({String? courseCode}) => _net(() => store
      .materials
      .where((m) => courseCode == null || m.courseCode == courseCode)
      .toList());

  @override
  Future<List<FfcsSwap>> getSwaps() => _net(() => List.of(store.ffcsSwaps));

  @override
  Future<FfcsSwap> createSwap({
    required String courseCode,
    required String haveSlot,
    required String wantSlot,
    String? note,
  }) =>
      _net(() {
        final swap = FfcsSwap(
          id: store.newId(),
          courseCode: courseCode,
          haveSlot: haveSlot,
          wantSlot: wantSlot,
          poster: Author(fullName: store.me.fullName, regNo: store.me.regNo),
          createdAt: DateTime.now(),
          note: note,
        );
        store.ffcsSwaps.insert(0, swap);
        return swap;
      });
}

class FakeServicesApi implements ServicesApi {
  FakeServicesApi(this.store);
  final FakeStore store;

  @override
  Future<List<MessMeal>> getMessMenu(DateTime date) => _net(() => List.of(store.messMenu));

  @override
  Future<MessMeal> voteMeal(DateTime date, MealType meal, int value) => _net(() {
        final i = store.messMenu.indexWhere((m) => m.meal == meal);
        final m = store.messMenu[i];
        final updated = m.copyWith(score: m.score - m.myVote + value, myVote: value);
        store.messMenu[i] = updated;
        return updated;
      });

  @override
  Future<List<Faculty>> listFaculty({String? query}) => _net(() {
        final q = query?.trim().toLowerCase();
        return store.faculty
            .where((f) => q == null || q.isEmpty || f.name.toLowerCase().contains(q))
            .toList();
      });

  @override
  Future<List<CabTrip>> listCabTrips() => _net(() =>
      store.cabTrips.values.toList()..sort((a, b) => a.departsAt.compareTo(b.departsAt)));

  @override
  Future<CabTrip> joinCabTrip(String tripId) => _net(() {
        final t = store.cabTrips[tripId];
        if (t == null) throw const ApiException('NOT_FOUND', 'Trip not found');
        if (t.joined) throw const ApiException('CONFLICT', 'Already joined');
        if (t.isFull) throw const ApiException('CONFLICT', 'Trip is full');
        final updated = t.copyWith(membersCount: t.membersCount + 1, joined: true);
        store.cabTrips[tripId] = updated;
        return updated;
      });

  @override
  Future<List<Listing>> listListings({ListingCategory? category}) => _net(() =>
      store.listings.where((l) => category == null || l.category == category).toList());

  @override
  Future<List<LostFoundItem>> listLostFound({LostFoundKind? kind}) =>
      _net(() => store.lostFound.where((i) => kind == null || i.kind == kind).toList());
}
