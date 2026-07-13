import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/app_config.dart';
import '../fake/fake_apis.dart';
import '../fake/fake_store.dart';
import 'apis.dart';

/// Single shared in-memory store for the fake layer (dev/offline mode).
final fakeStoreProvider = Provider<FakeStore>((ref) {
  final store = FakeStore();
  ref.onDispose(store.dispose);
  return store;
});

Never _httpNotWiredYet() => throw UnimplementedError(
    'HTTP API layer lands with backend M1 (spec agent-assist/06). Run with USE_FAKE_API=true.');

final authApiProvider = Provider<AuthApi>((ref) =>
    AppConfig.useFakeApi ? FakeAuthApi(ref.watch(fakeStoreProvider)) : _httpNotWiredYet());

final foodApiProvider = Provider<FoodApi>((ref) =>
    AppConfig.useFakeApi ? FakeFoodApi(ref.watch(fakeStoreProvider)) : _httpNotWiredYet());

final feedApiProvider = Provider<FeedApi>((ref) =>
    AppConfig.useFakeApi ? FakeFeedApi(ref.watch(fakeStoreProvider)) : _httpNotWiredYet());

final academicsApiProvider = Provider<AcademicsApi>((ref) =>
    AppConfig.useFakeApi ? FakeAcademicsApi(ref.watch(fakeStoreProvider)) : _httpNotWiredYet());

final servicesApiProvider = Provider<ServicesApi>((ref) =>
    AppConfig.useFakeApi ? FakeServicesApi(ref.watch(fakeStoreProvider)) : _httpNotWiredYet());
