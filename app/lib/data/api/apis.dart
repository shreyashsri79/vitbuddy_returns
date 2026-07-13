/// Abstract API surfaces. UI/providers depend ONLY on these.
/// Fake implementations: `lib/data/fake/`. HTTP implementations arrive with
/// the Go backend (spec agent-assist/04) and must not change these signatures.
library;

import '../models/academics.dart';
import '../models/feed.dart';
import '../models/food.dart';
import '../models/services.dart';
import '../models/user.dart';

class ApiException implements Exception {
  const ApiException(this.code, this.message);

  final String code; // spec 00 §2.7 canonical codes
  final String message;

  @override
  String toString() => message;
}

abstract class AuthApi {
  /// Returns normally when OTP was sent.
  Future<void> register({
    required String email,
    required String password,
    required String fullName,
    required String regNo,
  });

  Future<Session> verifyOtp({required String email, required String code});

  Future<Session> login({required String email, required String password});

  Future<StudentProfile> saveProfile(StudentProfile profile);
}

abstract class FoodApi {
  Future<List<Vendor>> listVendors();

  Future<List<MenuCategory>> getMenu(String vendorId);

  /// Creates the order and (in fake mode) auto-advances its status over time.
  Future<Order> createOrder({
    required String vendorId,
    required List<CartLine> lines,
    String? pickupNote,
  });

  Future<Order> getOrder(String orderId);

  Future<List<Order>> listOrders();

  Future<Order> cancelOrder(String orderId);
}

abstract class FeedApi {
  Future<List<Announcement>> listAnnouncements({AnnouncementCategory? category});

  Future<Announcement> registerForEvent(String announcementId);

  Future<List<Post>> listPosts({PostType? type});

  Future<Post> createPost({
    required PostType type,
    required String title,
    required String body,
    String? courseCode,
    String? slotCode,
  });

  Future<List<Comment>> listComments(String postId);

  Future<Comment> addComment(String postId, String body);

  Future<Post> votePost(String postId, int value);
}

abstract class AcademicsApi {
  Future<List<SlotMeeting>> getSlotMeetings();

  Future<List<UserCourse>> getCourses();

  Future<List<AttendanceSummary>> getAttendanceSummaries();

  Future<AttendanceSummary> logAttendance(String courseId, {required bool present});

  Future<List<CourseMarks>> getMarks();

  Future<List<SemesterRecord>> getSemesterRecords();

  Future<List<ResourceMaterial>> getMaterials({String? courseCode});

  Future<List<FfcsSwap>> getSwaps();

  Future<FfcsSwap> createSwap({
    required String courseCode,
    required String haveSlot,
    required String wantSlot,
    String? note,
  });
}

abstract class ServicesApi {
  Future<List<MessMeal>> getMessMenu(DateTime date);

  Future<MessMeal> voteMeal(DateTime date, MealType meal, int value);

  Future<List<Faculty>> listFaculty({String? query});

  Future<List<CabTrip>> listCabTrips();

  Future<CabTrip> joinCabTrip(String tripId);

  Future<List<Listing>> listListings({ListingCategory? category});

  Future<List<LostFoundItem>> listLostFound({LostFoundKind? kind});
}
