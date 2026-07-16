// DEV-ONLY dummy dataset backing the fake API layer.
// Kept deliberately after backend integration as the offline test fixture.
// Everything mutable lives here so fake APIs share one state.
import 'dart:async';
import 'dart:convert';
import 'dart:math';

import '../models/academics.dart';
import '../models/feed.dart';
import '../models/food.dart';
import '../models/services.dart';
import '../models/user.dart';

class FakeStore {
  FakeStore() {
    _seed();
  }

  final _rng = Random();
  DateTime get _now => DateTime.now();

  String newId() => _rng.nextInt(0xFFFFFFFF).toRadixString(16).padLeft(8, '0');

  // ---- session ----
  late User me;
  StudentProfile? myProfile;
  late String gateSecretB64;

  // ---- food ----
  final vendors = <Vendor>[];
  final menus = <String, List<MenuCategory>>{}; // vendorId → categories
  final orders = <String, Order>{};
  final _orderTimers = <Timer>[];

  // ---- feed ----
  final announcements = <Announcement>[];
  final posts = <Post>[];
  final comments = <String, List<Comment>>{}; // postId → comments

  // ---- academics ----
  final slotMeetings = <SlotMeeting>[];
  final courses = <UserCourse>[];
  final attendance = <String, AttendanceSummary>{}; // courseId → summary
  final marks = <CourseMarks>[];
  final semesterRecords = <SemesterRecord>[];
  final materials = <ResourceMaterial>[];
  final ffcsSwaps = <FfcsSwap>[];

  // ---- services ----
  final messMenu = <MessMeal>[];
  final faculty = <Faculty>[];
  final cabTrips = <String, CabTrip>{};
  final listings = <Listing>[];
  final lostFound = <LostFoundItem>[];

  void dispose() {
    for (final t in _orderTimers) {
      t.cancel();
    }
  }

  // ==========================================================================

  void _seed() {
    me = const User(
      id: 'u-demo',
      email: 'demo.user2022@vitbhopal.ac.in',
      fullName: 'Demo User',
      regNo: '22BCE10045',
    );
    gateSecretB64 = base64Encode(List<int>.generate(32, (i) => (i * 37 + 11) & 0xFF));

    _seedFood();
    _seedFeed();
    _seedAcademics();
    _seedServices();
  }

  void _seedFood() {
    vendors.addAll(const [
      Vendor(id: 'v-foodys', name: 'Foodys', location: 'Near SJT', isOpen: true, avgPrepSeconds: 480, queueLength: 6, emoji: '🍜'),
      Vendor(id: 'v-dc', name: 'Darling Chats', location: 'Foodcourt, TT', isOpen: true, avgPrepSeconds: 600, queueLength: 11, emoji: '🥪'),
      Vendor(id: 'v-gazebo', name: 'Gazebo', location: 'Near Library', isOpen: true, avgPrepSeconds: 300, queueLength: 2, emoji: '☕'),
      Vendor(id: 'v-night', name: 'Night Canteen', location: 'MH Block Q', isOpen: false, avgPrepSeconds: 540, queueLength: 0, emoji: '🌙'),
    ]);

    MenuItem it(String v, String id, String name, int rupees, {bool veg = true, bool avail = true, String? desc}) =>
        MenuItem(id: id, vendorId: v, name: name, pricePaise: rupees * 100, isVeg: veg, isAvailable: avail, description: desc);

    menus['v-foodys'] = [
      MenuCategory(id: 'c1', name: 'Maggi Corner', items: [
        it('v-foodys', 'm1', 'Classic Maggi', 40, desc: 'The 2 AM lifesaver'),
        it('v-foodys', 'm2', 'Cheese Maggi', 60),
        it('v-foodys', 'm3', 'Egg Maggi', 55, veg: false),
      ]),
      MenuCategory(id: 'c2', name: 'Rice & Noodles', items: [
        it('v-foodys', 'm4', 'Veg Fried Rice', 90),
        it('v-foodys', 'm5', 'Chicken Fried Rice', 120, veg: false),
        it('v-foodys', 'm6', 'Hakka Noodles', 95, avail: false),
      ]),
    ];
    menus['v-dc'] = [
      MenuCategory(id: 'c3', name: 'Sandwiches', items: [
        it('v-dc', 'm7', 'Grilled Cheese Sandwich', 70),
        it('v-dc', 'm8', 'Chicken Club Sandwich', 110, veg: false),
      ]),
      MenuCategory(id: 'c4', name: 'Chats', items: [
        it('v-dc', 'm9', 'Pani Puri', 40),
        it('v-dc', 'm10', 'Bhel Puri', 50),
      ]),
    ];
    menus['v-gazebo'] = [
      MenuCategory(id: 'c5', name: 'Beverages', items: [
        it('v-gazebo', 'm11', 'Cold Coffee', 60),
        it('v-gazebo', 'm12', 'Masala Chai', 20),
        it('v-gazebo', 'm13', 'Fresh Lime Soda', 40),
      ]),
      MenuCategory(id: 'c6', name: 'Quick Bites', items: [
        it('v-gazebo', 'm14', 'Samosa (2 pc)', 30),
        it('v-gazebo', 'm15', 'Veg Puff', 25),
      ]),
    ];
    menus['v-night'] = [
      MenuCategory(id: 'c7', name: 'Late Night', items: [
        it('v-night', 'm16', 'Bun Omelette', 50, veg: false),
        it('v-night', 'm17', 'Paratha Roll', 65),
      ]),
    ];
  }

  /// Creates an order that auto-advances placed → accepted → preparing → ready,
  /// simulating the merchant so the tracker screen is demoable offline.
  Order createOrder(String vendorId, List<CartLine> lines, String? note) {
    final vendor = vendors.firstWhere((v) => v.id == vendorId);
    final id = newId();
    final order = Order(
      id: id,
      shortCode: 'FD-${1000 + _rng.nextInt(9000)}',
      vendorId: vendorId,
      vendorName: vendor.name,
      status: OrderStatus.placed,
      items: [
        for (final l in lines) OrderItem(name: l.item.name, pricePaise: l.item.pricePaise, quantity: l.quantity),
      ],
      totalPaise: lines.fold(0, (s, l) => s + l.totalPaise),
      createdAt: _now,
      queueAhead: vendor.queueLength,
      etaSeconds: vendor.queueLength * vendor.avgPrepSeconds ~/ 3,
      pickupTokenPayload: 'CCOV1|$id|fake-signature-dev-only',
    );
    orders[id] = order;
    _advance(id, OrderStatus.accepted, const Duration(seconds: 8));
    _advance(id, OrderStatus.preparing, const Duration(seconds: 16));
    _advance(id, OrderStatus.ready, const Duration(seconds: 35));
    return order;
  }

  void _advance(String id, OrderStatus to, Duration after) {
    _orderTimers.add(Timer(after, () {
      final o = orders[id];
      if (o == null || !o.status.isActive || o.status.index >= to.index) return;
      orders[id] = o.copyWith(
        status: to,
        queueAhead: to == OrderStatus.ready ? 0 : (o.queueAhead / 2).floor(),
        etaSeconds: to == OrderStatus.ready ? 0 : o.etaSeconds ~/ 2,
      );
    }));
  }

  void _seedFeed() {
    final now = _now;
    announcements.addAll([
      Announcement(
        id: 'a1', clubName: 'IEEE Computer Society', clubEmoji: '🤖',
        category: AnnouncementCategory.clubsEvents,
        title: 'Hack-A-Bot 2026 — 24hr Hackathon',
        body: 'Build autonomous bots, win up to ₹50,000. Teams of 4. Snacks and energy drinks on the house.',
        createdAt: now.subtract(const Duration(hours: 3)),
        eventMode: EventMode.freeRegister,
        eventStartsAt: now.add(const Duration(days: 6)),
        venue: 'Anna Auditorium', seatLimit: 200, registeredCount: 143,
      ),
      Announcement(
        id: 'a2', clubName: 'Riviera Core', clubEmoji: '🎪',
        category: AnnouncementCategory.festivals,
        title: 'Riviera Pro-Show Tickets Live',
        body: 'International artist night. Limited seats, external ticketing portal.',
        createdAt: now.subtract(const Duration(hours: 9)),
        eventMode: EventMode.paidExternal,
        eventStartsAt: now.add(const Duration(days: 20)),
        venue: 'Main Stage', pricePaise: 79900,
        externalPayUrl: 'https://example.edu/riviera/tickets',
      ),
      Announcement(
        id: 'a3', clubName: 'Office of Academics', clubEmoji: '🏛️',
        category: AnnouncementCategory.official,
        title: 'CAT-2 Schedule Released',
        body: 'CAT-2 runs 28 Jul – 3 Aug. Slot-wise schedule on VTOP. Hall tickets mandatory.',
        createdAt: now.subtract(const Duration(days: 1)),
      ),
      Announcement(
        id: 'a4', clubName: 'CodeChef VIT', clubEmoji: '👨‍🍳',
        category: AnnouncementCategory.academics,
        title: 'DSA Bootcamp — Week 3: Graphs',
        body: 'BFS/DFS + contest. Bring laptops. No prerequisites beyond week 2.',
        createdAt: now.subtract(const Duration(days: 2)),
        eventMode: EventMode.freeRegister,
        eventStartsAt: now.add(const Duration(days: 2)),
        venue: 'SJT 126', registeredCount: 67,
      ),
    ]);

    const authors = [
      Author(fullName: 'Ananya Sharma', regNo: '22BCE1042'),
      Author(fullName: 'Rohan Iyer', regNo: '21BEC3310'),
      Author(fullName: 'Priya Nair', regNo: '23BCE0871'),
      Author(fullName: 'Arjun Mehta', regNo: '22BIT0455'),
    ];
    posts.addAll([
      Post(
        id: 'p1', type: PostType.projectRecruit,
        title: 'Need Go developer — Distributed Systems project',
        body: 'Building a Raft implementation for CSE4001. Have 2/4 members. Slot L31+L32. DM if you know channels from goroutines.',
        author: authors[0], courseCode: 'CSE4001', slotCode: 'L31+L32',
        createdAt: now.subtract(const Duration(hours: 2)), score: 12, commentCount: 4,
      ),
      Post(
        id: 'p2', type: PostType.slotNotice,
        title: 'A1 slot — DA-2 deadline moved?',
        body: 'Prof said in class deadline moved to Friday but VTOP still shows Wednesday. Can anyone confirm?',
        author: authors[1], slotCode: 'A1',
        createdAt: now.subtract(const Duration(hours: 5)), score: 8, commentCount: 6,
      ),
      Post(
        id: 'p3', type: PostType.general,
        title: 'Best spot on campus to study after 10pm?',
        body: 'Library closes too early during non-exam weeks. Where does everyone go?',
        author: authors[2],
        createdAt: now.subtract(const Duration(hours: 20)), score: 31, commentCount: 12,
      ),
      Post(
        id: 'p4', type: PostType.projectRecruit,
        title: 'Flutter dev wanted for capstone — health-tech',
        body: 'Capstone team forming. Need one Flutter person, we cover ML + backend. Slot F1.',
        author: authors[3], courseCode: 'CSE4099', slotCode: 'F1',
        createdAt: now.subtract(const Duration(days: 1)), score: 5, commentCount: 2,
      ),
    ]);
    comments['p2'] = [
      Comment(id: 'cm1', body: 'Confirmed, he posted on the class group — Friday EOD.', author: authors[0], createdAt: now.subtract(const Duration(hours: 4)), score: 5),
      Comment(id: 'cm2', body: 'VTOP updates lag by a day usually, go by what he said.', author: authors[3], createdAt: now.subtract(const Duration(hours: 3)), score: 2),
    ];
    comments['p1'] = [
      Comment(id: 'cm3', body: 'Interested! Sent you a message.', author: authors[2], createdAt: now.subtract(const Duration(hours: 1)), score: 1),
    ];
  }

  void _seedAcademics() {
    // Compact subset of the VIT slot matrix — enough for a full-looking week.
    slotMeetings.addAll(const [
      // A1: Mon 08:00, Wed 09:00
      SlotMeeting(code: 'A1', dayOfWeek: 1, startsAt: '08:00', endsAt: '08:50'),
      SlotMeeting(code: 'A1', dayOfWeek: 3, startsAt: '09:00', endsAt: '09:50'),
      // B1: Tue 08:00, Thu 09:00
      SlotMeeting(code: 'B1', dayOfWeek: 2, startsAt: '08:00', endsAt: '08:50'),
      SlotMeeting(code: 'B1', dayOfWeek: 4, startsAt: '09:00', endsAt: '09:50'),
      // C1: Wed 08:00, Fri 09:00
      SlotMeeting(code: 'C1', dayOfWeek: 3, startsAt: '08:00', endsAt: '08:50'),
      SlotMeeting(code: 'C1', dayOfWeek: 5, startsAt: '09:00', endsAt: '09:50'),
      // D1: Mon 10:00, Thu 08:00
      SlotMeeting(code: 'D1', dayOfWeek: 1, startsAt: '10:00', endsAt: '10:50'),
      SlotMeeting(code: 'D1', dayOfWeek: 4, startsAt: '08:00', endsAt: '08:50'),
      // E1: Tue 10:00, Fri 08:00
      SlotMeeting(code: 'E1', dayOfWeek: 2, startsAt: '10:00', endsAt: '10:50'),
      SlotMeeting(code: 'E1', dayOfWeek: 5, startsAt: '08:00', endsAt: '08:50'),
      // F1: Mon 09:00, Wed 10:00
      SlotMeeting(code: 'F1', dayOfWeek: 1, startsAt: '09:00', endsAt: '09:50'),
      SlotMeeting(code: 'F1', dayOfWeek: 3, startsAt: '10:00', endsAt: '10:50'),
      // TA1: Fri 10:00
      SlotMeeting(code: 'TA1', dayOfWeek: 5, startsAt: '10:00', endsAt: '10:50'),
      // TB1: Mon 11:00
      SlotMeeting(code: 'TB1', dayOfWeek: 1, startsAt: '11:00', endsAt: '11:50'),
      // Labs
      SlotMeeting(code: 'L31+L32', dayOfWeek: 2, startsAt: '14:00', endsAt: '15:40', isLab: true),
      SlotMeeting(code: 'L45+L46', dayOfWeek: 4, startsAt: '15:00', endsAt: '16:40', isLab: true),
    ]);

    courses.addAll(const [
      UserCourse(id: 'uc1', courseCode: 'CSE1007', courseTitle: 'Java Programming', facultyName: 'Prof. Kumar', slotCodes: ['A1', 'TA1'], credits: 4, colorHex: '#4F46E5'),
      UserCourse(id: 'uc2', courseCode: 'CSE4001', courseTitle: 'Distributed Systems', facultyName: 'Prof. Lakshmi', slotCodes: ['B1', 'L31+L32'], credits: 4, colorHex: '#059669'),
      UserCourse(id: 'uc3', courseCode: 'MAT2001', courseTitle: 'Statistics for Engineers', facultyName: 'Prof. Reddy', slotCodes: ['C1'], credits: 3, colorHex: '#D97706'),
      UserCourse(id: 'uc4', courseCode: 'CSE3502', courseTitle: 'Information Security', facultyName: 'Prof. Menon', slotCodes: ['D1'], credits: 3, colorHex: '#DC2626'),
      UserCourse(id: 'uc5', courseCode: 'HUM1021', courseTitle: 'Ethics and Values', facultyName: 'Prof. Das', slotCodes: ['E1'], credits: 2, colorHex: '#7C3AED'),
      UserCourse(id: 'uc6', courseCode: 'CSE3501', courseTitle: 'Machine Learning Lab', facultyName: 'Prof. Menon', slotCodes: ['L45+L46'], credits: 1, colorHex: '#0891B2'),
    ]);

    attendance.addAll({
      'uc1': const AttendanceSummary(courseId: 'uc1', courseCode: 'CSE1007', courseTitle: 'Java Programming', attended: 21, total: 26),
      'uc2': const AttendanceSummary(courseId: 'uc2', courseCode: 'CSE4001', courseTitle: 'Distributed Systems', attended: 24, total: 25),
      'uc3': const AttendanceSummary(courseId: 'uc3', courseCode: 'MAT2001', courseTitle: 'Statistics for Engineers', attended: 14, total: 20),
      'uc4': const AttendanceSummary(courseId: 'uc4', courseCode: 'CSE3502', courseTitle: 'Information Security', attended: 18, total: 22),
      'uc5': const AttendanceSummary(courseId: 'uc5', courseCode: 'HUM1021', courseTitle: 'Ethics and Values', attended: 12, total: 18),
      'uc6': const AttendanceSummary(courseId: 'uc6', courseCode: 'CSE3501', courseTitle: 'Machine Learning Lab', attended: 8, total: 8),
    });

    marks.addAll(const [
      CourseMarks(courseId: 'uc1', courseCode: 'CSE1007', entries: [
        MarkEntry(component: 'CAT-1', scored: 38, maxMarks: 50, weightPct: 15),
        MarkEntry(component: 'CAT-2', scored: 42, maxMarks: 50, weightPct: 15),
        MarkEntry(component: 'DA-1', scored: 9, maxMarks: 10, weightPct: 10),
        MarkEntry(component: 'DA-2', scored: null, maxMarks: 10, weightPct: 10),
        MarkEntry(component: 'Quiz', scored: 7, maxMarks: 10, weightPct: 10),
        MarkEntry(component: 'FAT', scored: null, maxMarks: 100, weightPct: 40),
      ]),
      CourseMarks(courseId: 'uc2', courseCode: 'CSE4001', entries: [
        MarkEntry(component: 'CAT-1', scored: 44, maxMarks: 50, weightPct: 15),
        MarkEntry(component: 'CAT-2', scored: null, maxMarks: 50, weightPct: 15),
        MarkEntry(component: 'Lab FAT', scored: null, maxMarks: 50, weightPct: 30),
        MarkEntry(component: 'FAT', scored: null, maxMarks: 100, weightPct: 40),
      ]),
      CourseMarks(courseId: 'uc3', courseCode: 'MAT2001', entries: [
        MarkEntry(component: 'CAT-1', scored: 29, maxMarks: 50, weightPct: 15),
        MarkEntry(component: 'CAT-2', scored: 33, maxMarks: 50, weightPct: 15),
        MarkEntry(component: 'DA-1', scored: 8, maxMarks: 10, weightPct: 10),
        MarkEntry(component: 'FAT', scored: null, maxMarks: 100, weightPct: 60),
      ]),
    ]);

    semesterRecords.addAll(const [
      SemesterRecord(semesterIndex: 1, sgpa: 8.9, credits: 22),
      SemesterRecord(semesterIndex: 2, sgpa: 9.1, credits: 24),
      SemesterRecord(semesterIndex: 3, sgpa: 8.4, credits: 23),
      SemesterRecord(semesterIndex: 4, sgpa: 8.75, credits: 25),
    ]);

    materials.addAll(const [
      ResourceMaterial(id: 'r1', courseCode: 'CSE1007', category: MaterialCategory.notes, title: 'Java Complete Unit 1–5 Master Notes', uploader: Author(fullName: 'Ananya Sharma', regNo: '22BCE1042'), score: 47, isPaid: false, facultyTag: 'Prof. Kumar'),
      ResourceMaterial(id: 'r2', courseCode: 'CSE1007', category: MaterialCategory.pyq, title: 'FAT 2024 + 2025 solved papers', uploader: Author(fullName: 'Rohan Iyer', regNo: '21BEC3310'), score: 63, isPaid: false),
      ResourceMaterial(id: 'r3', courseCode: 'CSE4001', category: MaterialCategory.notes, title: 'Distributed Systems — exam-ready bundle', uploader: Author(fullName: 'Arjun Mehta', regNo: '22BIT0455'), score: 21, isPaid: true, pricePaise: 9900, facultyTag: 'Prof. Lakshmi'),
      ResourceMaterial(id: 'r4', courseCode: 'CSE4001', category: MaterialCategory.labManual, title: 'DS Lab manual with outputs', uploader: Author(fullName: 'Priya Nair', regNo: '23BCE0871'), score: 12, isPaid: false),
      ResourceMaterial(id: 'r5', courseCode: 'MAT2001', category: MaterialCategory.pyq, title: 'Statistics CAT-2 PYQ pack (5 years)', uploader: Author(fullName: 'Sneha Rao', regNo: '21BCE2201'), score: 33, isPaid: false, facultyTag: 'Prof. Reddy'),
      ResourceMaterial(id: 'r6', courseCode: 'CSE3502', category: MaterialCategory.notes, title: 'InfoSec full-course premium notes', uploader: Author(fullName: 'Karthik M', regNo: '22BEE0102'), score: 18, isPaid: true, pricePaise: 14900),
    ]);

    final now2 = _now;
    ffcsSwaps.addAll([
      FfcsSwap(id: 's1', courseCode: 'CSE1007', haveSlot: 'A1', wantSlot: 'B1', poster: const Author(fullName: 'Divya P', regNo: '23BCE1500'), createdAt: now2.subtract(const Duration(hours: 2)), note: 'Clashing with my minor course'),
      FfcsSwap(id: 's2', courseCode: 'CSE4001', haveSlot: 'L31+L32', wantSlot: 'L45+L46', poster: const Author(fullName: 'Rohan Iyer', regNo: '21BEC3310'), createdAt: now2.subtract(const Duration(hours: 7))),
      FfcsSwap(id: 's3', courseCode: 'MAT2001', haveSlot: 'C1', wantSlot: 'E1', poster: const Author(fullName: 'Ananya Sharma', regNo: '22BCE1042'), createdAt: now2.subtract(const Duration(days: 1)), note: 'Want morning free for gym'),
    ]);
  }

  void _seedServices() {
    messMenu.addAll(const [
      MessMeal(meal: MealType.breakfast, items: ['Idli', 'Sambar', 'Coconut Chutney', 'Bread & Jam', 'Tea/Coffee'], score: 14),
      MessMeal(meal: MealType.lunch, items: ['Chapati', 'Paneer Butter Masala', 'Jeera Rice', 'Dal Tadka', 'Curd', 'Salad'], score: 23),
      MessMeal(meal: MealType.snacks, items: ['Vada Pav', 'Masala Chai'], score: -3),
      MessMeal(meal: MealType.dinner, items: ['Dosa', 'Tomato Chutney', 'Veg Kurma', 'Rice', 'Rasam'], score: 8),
    ]);

    faculty.addAll(const [
      Faculty(id: 'f1', name: 'Prof. Kumar S', school: 'SCOPE', cabin: 'SJT 401-A', teachingAvg: 4.2, gradingAvg: 3.8, strictnessAvg: 2.5, reviewCount: 34),
      Faculty(id: 'f2', name: 'Prof. Lakshmi R', school: 'SCOPE', cabin: 'SJT 316', teachingAvg: 4.7, gradingAvg: 4.1, strictnessAvg: 3.9, reviewCount: 51),
      Faculty(id: 'f3', name: 'Prof. Reddy V', school: 'SAS', cabin: 'TT 620', teachingAvg: 3.1, gradingAvg: 2.9, strictnessAvg: 4.5, reviewCount: 19),
      Faculty(id: 'f4', name: 'Prof. Menon A', school: 'SCOPE', cabin: 'SJT 512-B', teachingAvg: 4.4, gradingAvg: 4.6, strictnessAvg: 1.8, reviewCount: 42),
    ]);

    final now = _now;
    for (final t in [
      CabTrip(id: 'ct1', destination: 'Chennai Airport', departsAt: now.add(const Duration(days: 2, hours: 4)), seatsTotal: 4, membersCount: 2, creator: const Author(fullName: 'Sneha Rao', regNo: '21BCE2201'), notes: 'Indigo 6E-334, leaving from Main Gate'),
      CabTrip(id: 'ct2', destination: 'Bangalore Airport', departsAt: now.add(const Duration(days: 3)), seatsTotal: 6, membersCount: 5, creator: const Author(fullName: 'Karthik M', regNo: '22BEE0102')),
      CabTrip(id: 'ct3', destination: 'Katpadi Station', departsAt: now.add(const Duration(hours: 18)), seatsTotal: 3, membersCount: 1, creator: const Author(fullName: 'Divya P', regNo: '23BCE1500'), notes: 'Train at 21:40, want to leave by 20:30'),
    ]) {
      cabTrips[t.id] = t;
    }

    listings.addAll([
      Listing(id: 'l1', category: ListingCategory.calculator, title: 'Casio FX-991ES Plus', pricePaise: 60000, seller: const Author(fullName: 'Rohan Iyer', regNo: '21BEC3310'), createdAt: now.subtract(const Duration(days: 1)), expiresAt: now.add(const Duration(days: 6))),
      Listing(id: 'l2', category: ListingCategory.cycle, title: 'BTWIN MyBike — good condition', pricePaise: 350000, seller: const Author(fullName: 'Ananya Sharma', regNo: '22BCE1042'), createdAt: now.subtract(const Duration(days: 2)), expiresAt: now.add(const Duration(days: 5)), description: 'Graduating, must go. New tyres last month.'),
      Listing(id: 'l3', category: ListingCategory.books, title: 'Cormen CLRS + Tanenbaum OS (set)', pricePaise: 80000, seller: const Author(fullName: 'Arjun Mehta', regNo: '22BIT0455'), createdAt: now.subtract(const Duration(hours: 6)), expiresAt: now.add(const Duration(days: 7))),
      Listing(id: 'l4', category: ListingCategory.labCoat, title: 'Lab coat, size M, barely used', pricePaise: 15000, seller: const Author(fullName: 'Priya Nair', regNo: '23BCE0871'), createdAt: now.subtract(const Duration(days: 3)), expiresAt: now.add(const Duration(days: 4))),
    ]);

    lostFound.addAll([
      LostFoundItem(id: 'lf1', kind: LostFoundKind.found, title: 'Black JBL earbuds case', locationTag: 'TT Ground Floor Bench', reporter: const Author(fullName: 'Sneha Rao', regNo: '21BCE2201'), createdAt: now.subtract(const Duration(hours: 3))),
      LostFoundItem(id: 'lf2', kind: LostFoundKind.lost, title: 'Blue water bottle (Milton)', locationTag: 'SJT 4th floor', reporter: const Author(fullName: 'Karthik M', regNo: '22BEE0102'), createdAt: now.subtract(const Duration(hours: 8)), description: 'Has a CodeChef sticker on it'),
      LostFoundItem(id: 'lf3', kind: LostFoundKind.found, title: 'ID card — 23BME****', locationTag: 'Foodcourt entrance', reporter: const Author(fullName: 'Divya P', regNo: '23BCE1500'), createdAt: now.subtract(const Duration(days: 1))),
    ]);
  }
}
