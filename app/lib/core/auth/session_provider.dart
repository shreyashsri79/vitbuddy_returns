import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/api/providers.dart';
import '../../data/http/http_apis.dart';
import '../../data/models/user.dart';

const _prefsKey = 'session_v1';

/// Root auth state. null = logged out. Restored from SharedPreferences on boot.
/// NOTE: tokens/gate secret move to flutter_secure_storage when the real
/// backend is wired (spec 05 §4); prefs are fine for the fake layer.
class SessionNotifier extends AsyncNotifier<Session?> {
  @override
  Future<Session?> build() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_prefsKey);
    if (raw == null) return null;
    try {
      return Session.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      await prefs.remove(_prefsKey);
      return null;
    }
  }

  Future<void> _persist(Session? session) async {
    final prefs = await SharedPreferences.getInstance();
    if (session == null) {
      await prefs.remove(_prefsKey);
    } else {
      await prefs.setString(_prefsKey, jsonEncode(session.toJson()));
    }
  }

  Future<void> login(String email, String password) async {
    final session =
        await ref.read(authApiProvider).login(email: email, password: password);
    state = AsyncData(session);
    await _persist(session);
  }

  Future<void> verifyOtp(String email, String code) async {
    final session =
        await ref.read(authApiProvider).verifyOtp(email: email, code: code);
    state = AsyncData(session);
    await _persist(session);
  }

  Future<void> saveProfile(StudentProfile profile) async {
    final saved = await ref.read(authApiProvider).saveProfile(profile);
    final current = state.valueOrNull;
    if (current == null) return;
    final updated = current.copyWith(profile: saved);
    state = AsyncData(updated);
    await _persist(updated);
  }

  Future<void> logout() async {
    final api = ref.read(authApiProvider);
    if (api is HttpAuthApi) {
      try {
        await api.logout(); // best-effort server-side refresh-token revoke
      } catch (_) {}
    }
    await forceLogout();
  }

  /// Local-only teardown; also the refresh-failure path from the HTTP layer.
  Future<void> forceLogout() async {
    await ref.read(tokenStoreProvider).clear();
    state = const AsyncData(null);
    await _persist(null);
  }
}

final sessionProvider =
    AsyncNotifierProvider<SessionNotifier, Session?>(SessionNotifier.new);
