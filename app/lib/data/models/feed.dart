import 'user.dart';

enum AnnouncementCategory {
  clubsEvents('Clubs & Events'),
  academics('Academics'),
  festivals('Festivals'),
  official('Official');

  const AnnouncementCategory(this.label);
  final String label;
}

enum EventMode { none, freeRegister, paidExternal }

class Announcement {
  const Announcement({
    required this.id,
    required this.clubName,
    required this.clubEmoji,
    required this.category,
    required this.title,
    required this.body,
    required this.createdAt,
    this.eventMode = EventMode.none,
    this.eventStartsAt,
    this.venue,
    this.seatLimit,
    this.registeredCount = 0,
    this.pricePaise,
    this.externalPayUrl,
    this.myRegistered = false,
  });

  final String id;
  final String clubName;
  final String clubEmoji;
  final AnnouncementCategory category;
  final String title;
  final String body;
  final DateTime createdAt;
  final EventMode eventMode;
  final DateTime? eventStartsAt;
  final String? venue;
  final int? seatLimit;
  final int registeredCount;
  final int? pricePaise;
  final String? externalPayUrl;
  final bool myRegistered;

  Announcement copyWith({int? registeredCount, bool? myRegistered}) => Announcement(
        id: id,
        clubName: clubName,
        clubEmoji: clubEmoji,
        category: category,
        title: title,
        body: body,
        createdAt: createdAt,
        eventMode: eventMode,
        eventStartsAt: eventStartsAt,
        venue: venue,
        seatLimit: seatLimit,
        registeredCount: registeredCount ?? this.registeredCount,
        pricePaise: pricePaise,
        externalPayUrl: externalPayUrl,
        myRegistered: myRegistered ?? this.myRegistered,
      );
}

enum PostType {
  general('General'),
  projectRecruit('Team Up'),
  slotNotice('Slot Board');

  const PostType(this.label);
  final String label;
}

class Post {
  const Post({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.author,
    required this.createdAt,
    this.courseCode,
    this.slotCode,
    this.score = 0,
    this.commentCount = 0,
    this.myVote = 0,
  });

  final String id;
  final PostType type;
  final String title;
  final String body;
  final Author author;
  final DateTime createdAt;
  final String? courseCode;
  final String? slotCode;
  final int score;
  final int commentCount;
  final int myVote; // -1, 0, 1

  Post copyWith({int? score, int? myVote, int? commentCount}) => Post(
        id: id,
        type: type,
        title: title,
        body: body,
        author: author,
        createdAt: createdAt,
        courseCode: courseCode,
        slotCode: slotCode,
        score: score ?? this.score,
        commentCount: commentCount ?? this.commentCount,
        myVote: myVote ?? this.myVote,
      );
}

class Comment {
  const Comment({
    required this.id,
    required this.body,
    required this.author,
    required this.createdAt,
    this.score = 0,
  });

  final String id;
  final String body;
  final Author author;
  final DateTime createdAt;
  final int score;
}
