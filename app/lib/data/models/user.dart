class User {
  const User({
    required this.id,
    required this.email,
    required this.fullName,
    required this.regNo,
    this.roles = const ['student'],
  });

  final String id;
  final String email;
  final String fullName;
  final String regNo;
  final List<String> roles;

  Map<String, dynamic> toJson() => {
        'id': id,
        'email': email,
        'full_name': fullName,
        'reg_no': regNo,
        'roles': roles,
      };

  factory User.fromJson(Map<String, dynamic> json) => User(
        id: json['id'] as String,
        email: json['email'] as String,
        fullName: json['full_name'] as String,
        regNo: json['reg_no'] as String,
        roles: (json['roles'] as List).cast<String>(),
      );
}

class StudentProfile {
  const StudentProfile({
    required this.hostelBlock,
    required this.roomNo,
    required this.branch,
    required this.school,
    required this.messType,
    required this.semesterIndex,
    this.messCaterer,
  });

  final String hostelBlock;
  final String roomNo;
  final String branch;
  final String school;
  final String messType; // veg | non_veg | special
  final String? messCaterer;
  final int semesterIndex;

  Map<String, dynamic> toJson() => {
        'hostel_block': hostelBlock,
        'room_no': roomNo,
        'branch': branch,
        'school': school,
        'mess_type': messType,
        'mess_caterer': messCaterer,
        'semester_index': semesterIndex,
      };

  factory StudentProfile.fromJson(Map<String, dynamic> json) => StudentProfile(
        hostelBlock: json['hostel_block'] as String,
        roomNo: json['room_no'] as String,
        branch: json['branch'] as String,
        school: json['school'] as String,
        messType: json['mess_type'] as String,
        messCaterer: json['mess_caterer'] as String?,
        semesterIndex: json['semester_index'] as int,
      );
}

class Session {
  const Session({
    required this.user,
    required this.gateSecretB64,
    this.profile,
  });

  final User user;
  final StudentProfile? profile;

  /// Base64 secret powering the offline rotating gate QR (spec 02 §5).
  final String gateSecretB64;

  Session copyWith({StudentProfile? profile}) => Session(
        user: user,
        gateSecretB64: gateSecretB64,
        profile: profile ?? this.profile,
      );

  Map<String, dynamic> toJson() => {
        'user': user.toJson(),
        'profile': profile?.toJson(),
        'gate_secret_b64': gateSecretB64,
      };

  factory Session.fromJson(Map<String, dynamic> json) => Session(
        user: User.fromJson(json['user'] as Map<String, dynamic>),
        profile: json['profile'] == null
            ? null
            : StudentProfile.fromJson(json['profile'] as Map<String, dynamic>),
        gateSecretB64: json['gate_secret_b64'] as String,
      );
}

/// Real-name author block attached to all community content (spec 04 header).
class Author {
  const Author({required this.fullName, required this.regNo});

  final String fullName;
  final String regNo;

  String get display => '$fullName · $regNo';
}
