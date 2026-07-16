import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/session_provider.dart';
import '../../core/config/app_config.dart';
import '../fake/fake_apis.dart';
import '../fake/fake_store.dart';
import '../http/http_apis.dart';
import '../http/http_client.dart';
import '../http/token_store.dart';
import 'apis.dart';

/// Single shared in-memory store for the fake layer (offline UI mode, and the
/// fallback for features whose backend milestone hasn't shipped yet).
final fakeStoreProvider = Provider<FakeStore>((ref) {
  final store = FakeStore();
  ref.onDispose(store.dispose);
  return store;
});

final tokenStoreProvider = Provider<TokenStore>((ref) => TokenStore());

final apiClientProvider = Provider<ApiClient>((ref) => ApiClient(
      tokens: ref.watch(tokenStoreProvider),
      // Refresh rotation failed → session is dead; drop to the login screen.
      onAuthLost: () => ref.read(sessionProvider.notifier).forceLogout(),
    ));

final authApiProvider = Provider<AuthApi>((ref) => AppConfig.useFakeApi
    ? FakeAuthApi(ref.watch(fakeStoreProvider))
    : HttpAuthApi(ref.watch(apiClientProvider)));

final foodApiProvider = Provider<FoodApi>((ref) => AppConfig.useFakeApi
    ? FakeFoodApi(ref.watch(fakeStoreProvider))
    : HttpFoodApi(ref.watch(apiClientProvider)));

final feedApiProvider = Provider<FeedApi>((ref) => AppConfig.useFakeApi
    ? FakeFeedApi(ref.watch(fakeStoreProvider))
    : HttpFeedApi(ref.watch(apiClientProvider)));

final academicsApiProvider = Provider<AcademicsApi>((ref) =>
    AppConfig.useFakeApi
        ? FakeAcademicsApi(ref.watch(fakeStoreProvider))
        : HttpAcademicsApi(ref.watch(apiClientProvider),
            fallback: FakeAcademicsApi(ref.watch(fakeStoreProvider))));

/// Campus services backend is milestone M6 (spec 06) — fake until it ships.
final servicesApiProvider = Provider<ServicesApi>(
    (ref) => FakeServicesApi(ref.watch(fakeStoreProvider)));
