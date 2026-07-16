/// Global build-time configuration.
///
/// `USE_FAKE_API=false` (current default) talks to the Go backend at
/// [apiBaseUrl]. The fake in-memory layer stays available via
/// `--dart-define=USE_FAKE_API=true` for offline UI testing.
abstract final class AppConfig {
  static const useFakeApi =
      bool.fromEnvironment('USE_FAKE_API', defaultValue: false);

  /// Default matches the dockerised backend (`backend/docker-compose.yml`
  /// maps host port 80 to the server). Android emulators can't see the
  /// host's localhost — run with
  /// `--dart-define=API_BASE_URL=http://10.0.2.2:80/api/v1` there.
  static const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:80/api/v1',
  );

  /// Fake OTP accepted by the fake auth API.
  static const fakeOtp = '123456';

  static const attendanceThresholdPct = 75.0;

  /// Dev auto-pay: the backend's MockGateway accepts any payment whose
  /// signature is HMAC'd with the dev key secret, so the app settles orders
  /// itself right after placing them. Both dart-defines die when the real
  /// Razorpay checkout SDK lands (M2 Flutter track).
  static const devAutoPay =
      bool.fromEnvironment('DEV_AUTO_PAY', defaultValue: true);

  static const razorpayDevSecret =
      String.fromEnvironment('RAZORPAY_DEV_SECRET', defaultValue: 'dev_secret');
}
