import 'package:dio/dio.dart';

import '../../core/config/app_config.dart';
import '../api/apis.dart';
import 'token_store.dart';

/// Marker for requests that must not carry (or trigger refresh of) auth.
const kNoAuth = 'no_auth';
const _kRetried = 'auth_retried';

/// Dio wrapper implementing spec 05 §3.2:
///  - attach `Authorization: Bearer <access>` to every request
///  - on 401: single-flight refresh (POST /auth/refresh), retry once
///  - refresh failure → clear tokens, notify session (force logout)
///  - server error envelope (spec 00 §2.7) → [ApiException]
class ApiClient {
  ApiClient({required this.tokens, required this.onAuthLost})
      : dio = Dio(BaseOptions(
          baseUrl: AppConfig.apiBaseUrl,
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 20),
        )) {
    dio.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) async {
        if (options.extra[kNoAuth] != true) {
          final access = await tokens.accessToken();
          if (access != null) {
            options.headers['Authorization'] = 'Bearer $access';
          }
        }
        handler.next(options);
      },
      onError: (err, handler) async {
        final req = err.requestOptions;
        if (err.response?.statusCode == 401 &&
            req.extra[kNoAuth] != true &&
            req.extra[_kRetried] != true) {
          try {
            await _refreshSingleFlight();
            final access = await tokens.accessToken();
            req.headers['Authorization'] = 'Bearer $access';
            req.extra[_kRetried] = true;
            final response = await dio.fetch<dynamic>(req);
            return handler.resolve(response);
          } catch (_) {
            await tokens.clear();
            onAuthLost();
          }
        }
        handler.next(err);
      },
    ));
  }

  final Dio dio;
  final TokenStore tokens;
  final void Function() onAuthLost;

  Future<void>? _refreshing;

  /// All concurrent 401s share one refresh call (spec 05 §3.2 single-flight).
  Future<void> _refreshSingleFlight() {
    return _refreshing ??= _refresh().whenComplete(() => _refreshing = null);
  }

  Future<void> _refresh() async {
    final refresh = await tokens.refreshToken();
    if (refresh == null) {
      throw const ApiException('UNAUTHENTICATED', 'No session');
    }
    // Bare client: the refresh call itself must never recurse into this interceptor.
    final bare = Dio(BaseOptions(baseUrl: AppConfig.apiBaseUrl));
    final res = await bare.post<Map<String, dynamic>>(
      '/auth/refresh',
      data: {'refresh_token': refresh},
    );
    final t = (res.data!['data'] as Map<String, dynamic>)['tokens']
        as Map<String, dynamic>;
    await tokens.save(
      access: t['access_token'] as String,
      refresh: t['refresh_token'] as String,
    );
  }
}

/// Unwraps the `{data, meta, error}` envelope; converts failures to [ApiException].
Future<T> unwrap<T>(Future<Response<dynamic>> call) async {
  try {
    final res = await call;
    final body = res.data;
    if (body is Map<String, dynamic>) return body['data'] as T;
    return body as T;
  } on DioException catch (e) {
    final body = e.response?.data;
    if (body is Map<String, dynamic> && body['error'] is Map<String, dynamic>) {
      final err = body['error'] as Map<String, dynamic>;
      throw ApiException(err['code'] as String? ?? 'INTERNAL',
          err['message'] as String? ?? 'Something went wrong');
    }
    throw const ApiException('NETWORK', 'Could not reach the server');
  }
}
