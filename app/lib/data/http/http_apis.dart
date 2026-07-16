/// HTTP implementations of the API surfaces in `../api/apis.dart`, wired to
/// the Go backend (spec agent-assist/04). Mapping only — no business logic.
library;

import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';

import '../../core/config/app_config.dart';
import '../api/apis.dart';
import '../models/academics.dart';
import '../models/feed.dart';
import '../models/food.dart';
import '../models/user.dart';
import 'http_client.dart';

// ---- auth ----

class HttpAuthApi implements AuthApi {
  HttpAuthApi(this._client);

  final ApiClient _client;
  Dio get _dio => _client.dio;

  @override
  Future<void> register({
    required String email,
    required String password,
    required String fullName,
    required String regNo,
  }) =>
      unwrap<dynamic>(_dio.post('/auth/register',
          data: {
            'email': email,
            'password': password,
            'full_name': fullName,
            'reg_no': regNo,
          },
          options: Options(extra: {kNoAuth: true})));

  Future<Session> _sessionFrom(Map<String, dynamic> data) async {
    final tokens = data['tokens'] as Map<String, dynamic>;
    await _client.tokens.save(
      access: tokens['access_token'] as String,
      refresh: tokens['refresh_token'] as String,
    );
    final gate = data['gate_credential'] as Map<String, dynamic>?;
    return Session(
      user: User.fromJson(data['user'] as Map<String, dynamic>),
      profile: data['profile'] == null
          ? null
          : StudentProfile.fromJson(data['profile'] as Map<String, dynamic>),
      gateSecretB64: gate?['secret_b64'] as String? ?? '',
    );
  }

  @override
  Future<Session> verifyOtp(
      {required String email, required String code}) async {
    final data = await unwrap<Map<String, dynamic>>(_dio.post(
        '/auth/verify-otp',
        data: {'email': email, 'code': code, 'purpose': 'register'},
        options: Options(extra: {kNoAuth: true})));
    return _sessionFrom(data);
  }

  @override
  Future<Session> login(
      {required String email, required String password}) async {
    final data = await unwrap<Map<String, dynamic>>(_dio.post('/auth/login',
        data: {
          'email': email,
          'password': password,
          'device': {'platform': 'android'},
        },
        options: Options(extra: {kNoAuth: true})));
    return _sessionFrom(data);
  }

  @override
  Future<StudentProfile> saveProfile(StudentProfile profile) async {
    final data = await unwrap<Map<String, dynamic>>(
        _dio.put('/me/profile', data: profile.toJson()));
    return StudentProfile.fromJson(data);
  }

  Future<void> logout() async {
    await unwrap<dynamic>(_dio.post('/auth/logout'));
  }
}

// ---- food ----

const _vendorEmoji = ['🍜', '🍕', '🍔', '🥪', '🍩', '☕', '🥤', '🌮'];

class HttpFoodApi implements FoodApi {
  HttpFoodApi(this._client);

  final ApiClient _client;
  Dio get _dio => _client.dio;

  Vendor _vendor(Map<String, dynamic> j) => Vendor(
        id: j['id'] as String,
        name: j['name'] as String,
        location: j['location'] as String,
        isOpen: j['is_open'] as bool,
        avgPrepSeconds: j['avg_prep_seconds'] as int,
        queueLength: j['queue_length'] as int,
        emoji: _vendorEmoji[
            (j['name'] as String).hashCode.abs() % _vendorEmoji.length],
      );

  MenuItem _menuItem(Map<String, dynamic> j, String vendorId) => MenuItem(
        id: j['id'] as String,
        vendorId: vendorId,
        name: j['name'] as String,
        description: j['description'] as String?,
        pricePaise: (j['price_paise'] as num).toInt(),
        isVeg: j['is_veg'] as bool,
        isAvailable: j['is_available'] as bool,
      );

  OrderStatus _status(String s) => switch (s) {
        'pending_payment' => OrderStatus.pendingPayment,
        'placed' => OrderStatus.placed,
        'accepted' => OrderStatus.accepted,
        'preparing' => OrderStatus.preparing,
        'ready' => OrderStatus.ready,
        'completed' => OrderStatus.completed,
        // App shows refunded orders as cancelled; wallet/refund detail is v2 UI.
        _ => OrderStatus.cancelled,
      };

  Order _order(Map<String, dynamic> j) => Order(
        id: j['id'] as String,
        shortCode: j['short_code'] as String,
        vendorId: j['vendor_id'] as String,
        vendorName: j['vendor_name'] as String,
        status: _status(j['status'] as String),
        items: [
          for (final it in (j['items'] as List).cast<Map<String, dynamic>>())
            OrderItem(
              name: it['name'] as String,
              pricePaise: (it['price_paise'] as num).toInt(),
              quantity: it['quantity'] as int,
            ),
        ],
        totalPaise: (j['total_paise'] as num).toInt(),
        createdAt: DateTime.parse(j['created_at'] as String).toLocal(),
        queueAhead: j['queue_ahead'] as int? ?? 0,
        etaSeconds: j['eta_seconds'] as int? ?? 0,
        pickupTokenPayload: j['pickup_token_payload'] as String?,
      );

  @override
  Future<List<Vendor>> listVendors() async {
    final data = await unwrap<List<dynamic>>(_dio.get('/vendors'));
    return [for (final v in data.cast<Map<String, dynamic>>()) _vendor(v)];
  }

  @override
  Future<List<MenuCategory>> getMenu(String vendorId) async {
    final data =
        await unwrap<Map<String, dynamic>>(_dio.get('/vendors/$vendorId'));
    return [
      for (final c in (data['categories'] as List).cast<Map<String, dynamic>>())
        MenuCategory(
          id: c['id'] as String,
          name: c['name'] as String,
          items: [
            for (final it in (c['items'] as List).cast<Map<String, dynamic>>())
              _menuItem(it, vendorId),
          ],
        ),
    ];
  }

  @override
  Future<Order> createOrder({
    required String vendorId,
    required List<CartLine> lines,
    String? pickupNote,
  }) async {
    final data = await unwrap<Map<String, dynamic>>(_dio.post('/orders', data: {
      'vendor_id': vendorId,
      'items': [
        for (final l in lines)
          {'menu_item_id': l.item.id, 'quantity': l.quantity, 'note': l.note},
      ],
      'pickup_note': pickupNote,
    }));
    var order = _order(data['order'] as Map<String, dynamic>);

    // Dev-only auto-pay: the backend runs MockGateway outside prod, so the
    // client can settle the payment itself via /payments/verify using the dev
    // key secret (spec 03 §8.3 signature scheme). Dies when the real Razorpay
    // checkout SDK lands (M2 Flutter track) — the SDK produces the signature.
    if (AppConfig.devAutoPay && order.status == OrderStatus.pendingPayment) {
      final gatewayOrderId = data['razorpay_order_id'] as String;
      final paymentId =
          'pay_dev_${Random().nextInt(1 << 32).toRadixString(16)}';
      final sig = Hmac(sha256, utf8.encode(AppConfig.razorpayDevSecret))
          .convert(utf8.encode('$gatewayOrderId|$paymentId'))
          .toString();
      try {
        await unwrap<dynamic>(_dio.post('/payments/verify', data: {
          'razorpay_order_id': gatewayOrderId,
          'razorpay_payment_id': paymentId,
          'razorpay_signature': sig,
        }));
        order = await getOrder(order.id);
      } on ApiException {
        // Payment stays pending; the order screen will show it as awaiting payment.
      }
    }
    return order;
  }

  @override
  Future<Order> getOrder(String orderId) async {
    final data =
        await unwrap<Map<String, dynamic>>(_dio.get('/orders/$orderId'));
    return _order(data);
  }

  @override
  Future<List<Order>> listOrders() async {
    final data = await unwrap<List<dynamic>>(_dio.get('/orders'));
    return [for (final o in data.cast<Map<String, dynamic>>()) _order(o)];
  }

  @override
  Future<Order> cancelOrder(String orderId) async {
    final data = await unwrap<Map<String, dynamic>>(
        _dio.post('/orders/$orderId/cancel'));
    return _order(data);
  }
}

// ---- feed (announcements + community, spec 04 §6–§7) ----

class HttpFeedApi implements FeedApi {
  HttpFeedApi(this._client);

  final ApiClient _client;
  Dio get _dio => _client.dio;

  static const _categoryParam = {
    AnnouncementCategory.clubsEvents: 'clubs_events',
    AnnouncementCategory.academics: 'academics',
    AnnouncementCategory.festivals: 'festivals',
    AnnouncementCategory.official: 'official',
  };

  static const _categoryEmoji = {
    AnnouncementCategory.clubsEvents: '🎭',
    AnnouncementCategory.academics: '📚',
    AnnouncementCategory.festivals: '🎉',
    AnnouncementCategory.official: '🏛️',
  };

  AnnouncementCategory _category(String s) =>
      _categoryParam.entries.firstWhere((e) => e.value == s).key;

  Announcement _announcement(Map<String, dynamic> j) {
    final category = _category(j['category'] as String);
    final club = j['club'] as Map<String, dynamic>?;
    final event = j['event'] as Map<String, dynamic>?;
    return Announcement(
      id: j['id'] as String,
      clubName: club?['name'] as String? ?? 'VIT Official',
      clubEmoji: _categoryEmoji[category]!,
      category: category,
      title: j['title'] as String,
      body: j['body'] as String,
      createdAt: DateTime.parse(j['created_at'] as String).toLocal(),
      eventMode: switch (j['event_mode'] as String) {
        'free_register' => EventMode.freeRegister,
        'paid_external' => EventMode.paidExternal,
        _ => EventMode.none,
      },
      eventStartsAt: event?['starts_at'] == null
          ? null
          : DateTime.parse(event!['starts_at'] as String).toLocal(),
      venue: event?['venue'] as String?,
      seatLimit: event?['seat_limit'] as int?,
      registeredCount: event?['registered_count'] as int? ?? 0,
      pricePaise: (event?['price_paise'] as num?)?.toInt(),
      externalPayUrl: event?['external_pay_url'] as String?,
      myRegistered: j['my_registered'] as bool? ?? false,
    );
  }

  @override
  Future<List<Announcement>> listAnnouncements(
      {AnnouncementCategory? category}) async {
    final data = await unwrap<List<dynamic>>(
        _dio.get('/announcements', queryParameters: {
      if (category != null) 'category': _categoryParam[category],
    }));
    return [
      for (final a in data.cast<Map<String, dynamic>>()) _announcement(a)
    ];
  }

  @override
  Future<Announcement> registerForEvent(String announcementId) async {
    final data = await unwrap<Map<String, dynamic>>(
        _dio.post('/announcements/$announcementId/register'));
    return _announcement(data);
  }

  static const _typeParam = {
    PostType.general: 'general',
    PostType.projectRecruit: 'project_recruit',
    PostType.slotNotice: 'slot_notice',
  };

  Author _author(Map<String, dynamic> j) => Author(
        fullName: j['full_name'] as String,
        regNo: j['reg_no'] as String,
      );

  Post _post(Map<String, dynamic> j) => Post(
        id: j['id'] as String,
        type: _typeParam.entries.firstWhere((e) => e.value == j['type']).key,
        title: j['title'] as String,
        body: j['body'] as String,
        author: _author(j['author'] as Map<String, dynamic>),
        createdAt: DateTime.parse(j['created_at'] as String).toLocal(),
        courseCode: j['course_code'] as String?,
        slotCode: j['slot_code'] as String?,
        score: j['score'] as int? ?? 0,
        commentCount: j['comment_count'] as int? ?? 0,
        myVote: j['my_vote'] as int? ?? 0,
      );

  @override
  Future<List<Post>> listPosts({PostType? type}) async {
    final data =
        await unwrap<List<dynamic>>(_dio.get('/posts', queryParameters: {
      if (type != null) 'type': _typeParam[type],
    }));
    return [for (final p in data.cast<Map<String, dynamic>>()) _post(p)];
  }

  @override
  Future<Post> createPost({
    required PostType type,
    required String title,
    required String body,
    String? courseCode,
    String? slotCode,
  }) async {
    final data = await unwrap<Map<String, dynamic>>(_dio.post('/posts', data: {
      'type': _typeParam[type],
      'title': title,
      'body': body,
      if (courseCode != null) 'course_code': courseCode,
      if (slotCode != null) 'slot_code': slotCode,
    }));
    return _post(data);
  }

  Comment _comment(Map<String, dynamic> j) => Comment(
        id: j['id'] as String,
        body: j['body'] as String,
        author: _author(j['author'] as Map<String, dynamic>),
        createdAt: DateTime.parse(j['created_at'] as String).toLocal(),
        score: j['score'] as int? ?? 0,
      );

  @override
  Future<List<Comment>> listComments(String postId) async {
    final data =
        await unwrap<List<dynamic>>(_dio.get('/posts/$postId/comments'));
    return [for (final c in data.cast<Map<String, dynamic>>()) _comment(c)];
  }

  @override
  Future<Comment> addComment(String postId, String body) async {
    // Backend returns the full refreshed thread (spec 04 §7.7); newest is last.
    final data = await unwrap<List<dynamic>>(
        _dio.post('/posts/$postId/comments', data: {'body': body}));
    return _comment(data.cast<Map<String, dynamic>>().last);
  }

  @override
  Future<Post> votePost(String postId, int value) async {
    await unwrap<dynamic>(_dio.put('/votes', data: {
      'votable_type': 'post',
      'votable_id': postId,
      'value': value,
    }));
    final data = await unwrap<Map<String, dynamic>>(_dio.get('/posts/$postId'));
    return _post(data);
  }
}

// ---- academics ----

/// FFCS swaps have no backend endpoint (not in spec 04) — those calls fall
/// through to [fallback] (the fake layer). Everything else is live.
class HttpAcademicsApi implements AcademicsApi {
  HttpAcademicsApi(this._client, {required this.fallback});

  final ApiClient _client;
  final AcademicsApi fallback;
  Dio get _dio => _client.dio;

  @override
  Future<List<SlotMeeting>> getSlotMeetings() async {
    final data = await unwrap<List<dynamic>>(_dio.get('/slots'));
    return [
      for (final s in data.cast<Map<String, dynamic>>())
        SlotMeeting(
          code: s['code'] as String,
          dayOfWeek: s['day_of_week'] as int,
          startsAt: s['starts_at'] as String,
          endsAt: s['ends_at'] as String,
          isLab: s['is_lab'] as bool? ?? false,
        ),
    ];
  }

  UserCourse _course(Map<String, dynamic> j) => UserCourse(
        id: j['id'] as String,
        courseCode: j['course_code'] as String,
        courseTitle: j['course_title'] as String,
        facultyName: j['faculty_name'] as String?,
        slotCodes: (j['slot_codes'] as List).cast<String>(),
        credits: j['credits'] as int,
        colorHex: j['color_hex'] as String,
      );

  @override
  Future<List<UserCourse>> getCourses() async {
    final data = await unwrap<List<dynamic>>(_dio.get('/courses'));
    return [for (final c in data.cast<Map<String, dynamic>>()) _course(c)];
  }

  AttendanceSummary _summary(Map<String, dynamic> j) => AttendanceSummary(
        courseId: j['user_course_id'] as String,
        courseCode: j['course_code'] as String,
        courseTitle: j['course_title'] as String,
        attended: j['attended'] as int,
        total: j['total'] as int,
      );

  @override
  Future<List<AttendanceSummary>> getAttendanceSummaries() async {
    final data = await unwrap<List<dynamic>>(_dio.get('/attendance/summary'));
    return [for (final s in data.cast<Map<String, dynamic>>()) _summary(s)];
  }

  @override
  Future<AttendanceSummary> logAttendance(String courseId,
      {required bool present}) async {
    // The one-tap card logs "today, first slot of the course" — per-slot
    // logging arrives with the timetable-grid tap flow (05 §6).
    final courses = await getCourses();
    final course = courses.firstWhere((c) => c.id == courseId);
    final now = DateTime.now();
    final date = '${now.year.toString().padLeft(4, '0')}-'
        '${now.month.toString().padLeft(2, '0')}-'
        '${now.day.toString().padLeft(2, '0')}';
    await unwrap<dynamic>(_dio.post('/attendance/logs', data: {
      'user_course_id': courseId,
      'class_date': date,
      'slot_code': course.slotCodes.first,
      'mark': present ? 'present' : 'absent',
    }));
    final summaries = await getAttendanceSummaries();
    return summaries.firstWhere((s) => s.courseId == courseId);
  }

  @override
  Future<List<CourseMarks>> getMarks() async {
    final courses = await getCourses();
    final out = <CourseMarks>[];
    for (final c in courses) {
      final data =
          await unwrap<Map<String, dynamic>>(_dio.get('/marks/${c.id}'));
      out.add(CourseMarks(
        courseId: c.id,
        courseCode: c.courseCode,
        entries: [
          for (final e in (data['entries'] as List? ?? const [])
              .cast<Map<String, dynamic>>())
            MarkEntry(
              component: e['component'] as String,
              scored: (e['scored'] as num?)?.toDouble(),
              maxMarks: (e['max_marks'] as num).toDouble(),
              weightPct: (e['weight_pct'] as num).toDouble(),
            ),
        ],
      ));
    }
    return out;
  }

  @override
  Future<List<SemesterRecord>> getSemesterRecords() async {
    final data = await unwrap<Map<String, dynamic>>(_dio.get('/gpa'));
    return [
      for (final r in (data['records'] as List? ?? const [])
          .cast<Map<String, dynamic>>())
        SemesterRecord(
          semesterIndex: r['semester_index'] as int,
          sgpa: (r['sgpa'] as num).toDouble(),
          credits: r['credits'] as int,
        ),
    ];
  }

  @override
  Future<List<ResourceMaterial>> getMaterials({String? courseCode}) async {
    final data = await unwrap<List<dynamic>>(_dio.get('/materials',
        queryParameters: {if (courseCode != null) 'course': courseCode}));
    return [
      for (final m in data.cast<Map<String, dynamic>>())
        ResourceMaterial(
          id: m['id'] as String,
          courseCode: m['course_code'] as String,
          category: switch (m['category'] as String) {
            'pyq' => MaterialCategory.pyq,
            'lab_manual' => MaterialCategory.labManual,
            _ => MaterialCategory.notes,
          },
          title: m['title'] as String,
          uploader: Author(
            fullName: (m['uploader'] as Map<String, dynamic>)['full_name'] as String,
            regNo: (m['uploader'] as Map<String, dynamic>)['reg_no'] as String,
          ),
          score: m['score'] as int? ?? 0,
          isPaid: m['tier'] == 'paid',
          pricePaise: (m['price_paise'] as num?)?.toInt(),
          facultyTag: m['faculty_tag'] as String?,
        ),
    ];
  }

  @override
  Future<List<FfcsSwap>> getSwaps() => fallback.getSwaps();

  @override
  Future<FfcsSwap> createSwap({
    required String courseCode,
    required String haveSlot,
    required String wantSlot,
    String? note,
  }) =>
      fallback.createSwap(
          courseCode: courseCode,
          haveSlot: haveSlot,
          wantSlot: wantSlot,
          note: note);
}
