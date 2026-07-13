import 'user.dart';

enum MealType {
  breakfast('Breakfast'),
  lunch('Lunch'),
  snacks('Snacks'),
  dinner('Dinner');

  const MealType(this.label);
  final String label;
}

class MessMeal {
  const MessMeal({required this.meal, required this.items, this.score = 0, this.myVote = 0});

  final MealType meal;
  final List<String> items;
  final int score;
  final int myVote;

  MessMeal copyWith({int? score, int? myVote}) =>
      MessMeal(meal: meal, items: items, score: score ?? this.score, myVote: myVote ?? this.myVote);
}

class Faculty {
  const Faculty({
    required this.id,
    required this.name,
    required this.school,
    required this.cabin,
    required this.teachingAvg,
    required this.gradingAvg,
    required this.strictnessAvg,
    required this.reviewCount,
  });

  final String id;
  final String name;
  final String school;
  final String cabin;
  final double teachingAvg;
  final double gradingAvg;
  final double strictnessAvg;
  final int reviewCount;
}

class CabTrip {
  const CabTrip({
    required this.id,
    required this.destination,
    required this.departsAt,
    required this.seatsTotal,
    required this.membersCount,
    required this.creator,
    this.notes,
    this.joined = false,
  });

  final String id;
  final String destination;
  final DateTime departsAt;
  final int seatsTotal;
  final int membersCount;
  final Author creator;
  final String? notes;
  final bool joined;

  bool get isFull => membersCount >= seatsTotal;

  CabTrip copyWith({int? membersCount, bool? joined}) => CabTrip(
        id: id,
        destination: destination,
        departsAt: departsAt,
        seatsTotal: seatsTotal,
        membersCount: membersCount ?? this.membersCount,
        creator: creator,
        notes: notes,
        joined: joined ?? this.joined,
      );
}

enum ListingCategory {
  calculator('Calculator', '🧮'),
  mattress('Mattress', '🛏️'),
  cycle('Cycle', '🚲'),
  labCoat('Lab Coat', '🥼'),
  books('Books', '📚'),
  electronics('Electronics', '🔌'),
  other('Other', '📦');

  const ListingCategory(this.label, this.emoji);
  final String label;
  final String emoji;
}

class Listing {
  const Listing({
    required this.id,
    required this.category,
    required this.title,
    required this.pricePaise,
    required this.seller,
    required this.createdAt,
    required this.expiresAt,
    this.description,
  });

  final String id;
  final ListingCategory category;
  final String title;
  final String? description;
  final int pricePaise;
  final Author seller;
  final DateTime createdAt;
  final DateTime expiresAt;
}

enum LostFoundKind { lost, found }

class LostFoundItem {
  const LostFoundItem({
    required this.id,
    required this.kind,
    required this.title,
    required this.locationTag,
    required this.reporter,
    required this.createdAt,
    this.description,
  });

  final String id;
  final LostFoundKind kind;
  final String title;
  final String? description;
  final String locationTag;
  final Author reporter;
  final DateTime createdAt;
}
