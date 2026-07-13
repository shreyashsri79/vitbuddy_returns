import 'user.dart';

/// One meeting of a slot code. A code like A1 appears multiple times
/// (different days). Mirrors `slot_definitions` (spec 01 §6).
class SlotMeeting {
  const SlotMeeting({
    required this.code,
    required this.dayOfWeek, // ISO: 1 = Monday
    required this.startsAt, // 'HH:mm' campus-local
    required this.endsAt,
    this.isLab = false,
  });

  final String code;
  final int dayOfWeek;
  final String startsAt;
  final String endsAt;
  final bool isLab;
}

class UserCourse {
  const UserCourse({
    required this.id,
    required this.courseCode,
    required this.courseTitle,
    required this.slotCodes,
    required this.credits,
    required this.colorHex,
    this.facultyName,
  });

  final String id;
  final String courseCode;
  final String courseTitle;
  final String? facultyName;
  final List<String> slotCodes;
  final int credits;
  final String colorHex;
}

/// Computed attendance card — formulas fixed in spec 04 §8.7.
class AttendanceSummary {
  const AttendanceSummary({
    required this.courseId,
    required this.courseCode,
    required this.courseTitle,
    required this.attended,
    required this.total,
  });

  final String courseId;
  final String courseCode;
  final String courseTitle;
  final int attended;
  final int total;

  double get percentage => total == 0 ? 100 : attended / total * 100;

  /// Max upcoming classes skippable while staying >= 75%.
  int get canSkip {
    if (total == 0) return 0;
    final n = (attended / 0.75 - total).floor();
    return n < 0 ? 0 : n;
  }

  /// Consecutive classes that must be attended to climb back to 75%.
  int get mustAttend {
    if (percentage >= 75) return 0;
    return ((0.75 * total - attended) / 0.25).ceil();
  }

  AttendanceSummary copyWith({int? attended, int? total}) => AttendanceSummary(
        courseId: courseId,
        courseCode: courseCode,
        courseTitle: courseTitle,
        attended: attended ?? this.attended,
        total: total ?? this.total,
      );
}

class MarkEntry {
  const MarkEntry({
    required this.component,
    required this.maxMarks,
    required this.weightPct,
    this.scored,
  });

  final String component;
  final double? scored; // null = not taken yet
  final double maxMarks;
  final double weightPct;
}

class CourseMarks {
  const CourseMarks({required this.courseId, required this.courseCode, required this.entries});

  final String courseId;
  final String courseCode;
  final List<MarkEntry> entries;

  double get earned => entries
      .where((e) => e.scored != null)
      .fold(0, (sum, e) => sum + e.scored! / e.maxMarks * e.weightPct);

  double get remainingWeight =>
      entries.where((e) => e.scored == null).fold(0, (sum, e) => sum + e.weightPct);

  /// % needed across remaining components for a cutoff; null when nothing remains.
  double? requiredFor(double cutoff) {
    if (remainingWeight == 0) return null;
    final r = (cutoff - earned) / remainingWeight * 100;
    return r < 0 ? 0 : r;
  }
}

class SemesterRecord {
  const SemesterRecord({required this.semesterIndex, required this.sgpa, required this.credits});

  final int semesterIndex;
  final double sgpa;
  final int credits;
}

enum MaterialCategory {
  notes('Notes'),
  pyq('PYQ'),
  labManual('Lab Manual');

  const MaterialCategory(this.label);
  final String label;
}

class ResourceMaterial {
  const ResourceMaterial({
    required this.id,
    required this.courseCode,
    required this.category,
    required this.title,
    required this.uploader,
    required this.score,
    required this.isPaid,
    this.pricePaise,
    this.facultyTag,
  });

  final String id;
  final String courseCode;
  final MaterialCategory category;
  final String title;
  final Author uploader;
  final int score;
  final bool isPaid;
  final int? pricePaise;
  final String? facultyTag;
}

/// FFCS slot-swap request: student HAS a slot, WANTS another.
class FfcsSwap {
  const FfcsSwap({
    required this.id,
    required this.courseCode,
    required this.haveSlot,
    required this.wantSlot,
    required this.poster,
    required this.createdAt,
    this.note,
  });

  final String id;
  final String courseCode;
  final String haveSlot;
  final String wantSlot;
  final Author poster;
  final DateTime createdAt;
  final String? note;
}

double cgpaOf(List<SemesterRecord> records) {
  if (records.isEmpty) return 0;
  final totalCredits = records.fold<int>(0, (s, r) => s + r.credits);
  if (totalCredits == 0) return 0;
  return records.fold<double>(0, (s, r) => s + r.sgpa * r.credits) / totalCredits;
}
