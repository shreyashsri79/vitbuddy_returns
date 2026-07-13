/// Global build-time configuration.
///
/// `USE_FAKE_API=true` (current default) runs the app entirely against
/// in-memory dummy data — no server, no network. Flip the default to `false`
/// once the Go backend is wired up; the fake layer stays available via
/// `--dart-define=USE_FAKE_API=true` for offline UI testing.
abstract final class AppConfig {
  static const useFakeApi =
      bool.fromEnvironment('USE_FAKE_API', defaultValue: true);

  static const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:8080/api/v1',
  );

  /// Fake OTP accepted by the fake auth API.
  static const fakeOtp = '123456';

  static const attendanceThresholdPct = 75.0;
}
