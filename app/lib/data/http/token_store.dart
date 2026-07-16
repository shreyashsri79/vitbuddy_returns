import 'package:shared_preferences/shared_preferences.dart';

const _accessKey = 'auth_access_v1';
const _refreshKey = 'auth_refresh_v1';

/// Holds the JWT pair for the HTTP layer. In-memory copy for hot-path reads,
/// SharedPreferences for restart survival.
///
/// NOTE (spec 05 §4): tokens belong in flutter_secure_storage before any real
/// deployment. Prefs keep the dependency surface flat while the backend is
/// still dev-only — swap the persistence in this one file when hardening.
class TokenStore {
  String? _access;
  String? _refresh;
  bool _loaded = false;

  Future<void> _ensureLoaded() async {
    if (_loaded) return;
    final prefs = await SharedPreferences.getInstance();
    _access = prefs.getString(_accessKey);
    _refresh = prefs.getString(_refreshKey);
    _loaded = true;
  }

  Future<String?> accessToken() async {
    await _ensureLoaded();
    return _access;
  }

  Future<String?> refreshToken() async {
    await _ensureLoaded();
    return _refresh;
  }

  Future<void> save({required String access, required String refresh}) async {
    _access = access;
    _refresh = refresh;
    _loaded = true;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_accessKey, access);
    await prefs.setString(_refreshKey, refresh);
  }

  Future<void> clear() async {
    _access = null;
    _refresh = null;
    _loaded = true;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_accessKey);
    await prefs.remove(_refreshKey);
  }
}
