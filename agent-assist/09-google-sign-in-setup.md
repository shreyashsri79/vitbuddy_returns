# Google sign-in setup

VITBuddy accepts only verified Google Workspace accounts whose **email domain and `hd` claim are exactly `vitbhopal.ac.in`**. Google supplies the name, email and optional photo. The server derives registration from the final dotted email suffix, for example `shreyash.22bce10045@vitbhopal.ac.in` → `22BCE10045`. An address without a valid registration suffix gets a registration form. Hostel, room, branch, school, semester and mess are confirmed separately.

The local Web OAuth client is configured and the real Google button opens the VITBuddy sign-in screen. A university-account token exchange and native device checks still need verification. The rest of the Expo app still uses its labeled local campus demo; login does not silently make ordering, payments, academics or gate previews production services.

## Current workspace setup — 2026-10-22

- Google Cloud project: [VITBuddy](https://console.cloud.google.com/auth/clients?project=bold-quanta-468215-d2), with a Web application client named **VITBuddy Web Development**.
- Authorized JavaScript origins: `http://localhost` and `http://localhost:8081`; no redirect URIs, with External / Testing audience and only `openid`, email and profile permissions.
- Ignored `backend/.env` and `mobile/.env.local` contain the public client ID. Docker serves the configured API at `http://localhost/api/v1`; Google mode provides the protected login; the current user-directed preview temporarily uses demo mode (see below). No OAuth client secret is required or stored.
- The configured container API, CORS preflight, invalid-token rejection, live Google button and Google popup were checked. The popup identifies VITBuddy and shows `@vitbhopal.ac.in`. TypeScript and lint pass. An anonymous session-restore request returning 401 before login is expected.
- Google documents an [exception for basic identity-only Sign in with Google](https://support.google.com/cloud/answer/15549945): these accounts do not need to be added to the Testing user list. University Workspace administrator restrictions can still apply.
- The **VITBuddy Android Local Debug** OAuth client is registered for `in.vitbuddy.app` with generated debug certificate SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`. Native builds continue to use the Web client ID as their server audience. iOS OAuth and production signing certificates remain separate setup steps.

## Current preview override

The project has now been downgraded to **Expo SDK 57** at the user's request to match installed Expo Go 57.0.9. No Expo Go 58 update is needed for this checkout. The unused generated SDK 58 Android sources were removed; future native sources must be regenerated for SDK 57.

The user subsequently requested Expo Go and mock signup, and explicitly stopped Android SDK/native-build downloads. The in-progress native build was stopped and no APK was installed. Ignored `mobile/.env.local` now sets `EXPO_PUBLIC_AUTH_MODE=demo`; the active Expo Go server is on port 8087. Google configuration is retained for future connected builds. Mock `/login` routes to prefilled local onboarding and never creates a real session. Set the mode back to `google` only when resuming connected-auth work.

## Browser popup troubleshooting

If Google reports `Failed to open popup window`, the browser blocked the sign-in window before a token reached the API. Allow pop-ups specifically for `http://localhost:8081`, then click Continue with Google again. Firefox documents [per-site popup exceptions](https://support.mozilla.org/en-US/kb/pop-blocker-settings-exceptions-troubleshooting). Chrome was also checked locally: the real button opens Google's VITBuddy sign-in screen. Keep the university account restriction unchanged.

After a Google-button click, the app shows a recovery hint if the user is still on the sign-in page. The hint is bundled in all thirteen languages. A blocked window never creates a VITBuddy session or disables retries.

## 1. Create the Google Cloud project

1. Open [Google Auth Platform / Clients](https://console.cloud.google.com/auth/clients) and create/select a project for VITBuddy.
2. In Branding, set the app name **VITBuddy**, a support email and developer contact. Configure production homepage/privacy-policy URLs when publishing.
3. In Audience, choose **External** for a project you own outside the university organization. Use Internal only if the project belongs to the university Workspace organization and its administrator permits it. During testing, add your `@vitbhopal.ac.in` account as a test user if the console requires test users. University administrators may need to allow the OAuth client if their Workspace blocks third-party apps.
4. Keep permissions to **openid, email, profile**. This app does not request Gmail, Drive, contacts or Calendar access.

Reference: [Google's setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).

## 2. Create a Web application OAuth client

Create a client of type **Web application**. Add these Authorized JavaScript origins for local web testing:

- `http://localhost`
- `http://localhost:8081`

Add the real HTTPS frontend origin when deploying. Origins have no path. The implementation uses the Google button's popup callback, so it does not need an authorized redirect URI or a client secret. **Copy the Web client ID**, which ends in `.apps.googleusercontent.com`. The same Web client ID is used by the backend and as the native SDK's server audience.

Google renders the web button using its official [Google Identity Services library](https://developers.google.com/identity/gsi/web/guides/display-button). If your hosting sets a restrictive CSP or opener policy, follow Google's setup guide for the script/frame/connect sources and popup requirements.

## 3. Configure and run the backend

The Web client ID is public configuration, not a secret. Never put JWT private keys or provider/client secrets into `EXPO_PUBLIC_*` variables.

From `backend/`:

```bash
export CC_GOOGLE_CLIENT_IDS='YOUR_WEB_CLIENT_ID.apps.googleusercontent.com'
export CC_CORS_ALLOWED_ORIGINS='http://localhost:8081'
make run
```

`make run` starts the existing local infrastructure, applies migrations including `000015_google_identity`, and serves the Go API on port 8080. Existing PostgreSQL data is preserved.

For a persistent local Docker setup, copy `backend/.env.example` to ignored `backend/.env`, fill in the public Web client ID, and run `docker compose up -d --build --wait`. Compose passes the configured values into the app container, which serves the API at `http://localhost/api/v1` (host port 80). Set that URL in the Expo `.env.local` for this mode. OTP bypass is disabled unless explicitly enabled; Google tokens are always verified. The Go binary itself continues to read environment variables only.

Outside dev, set the existing stable JWT key configuration and explicit HTTPS CORS origins. Host frontend and API on the **same site**, such as `app.example.com` and `api.example.com`, or proxy `/api/v1` through the frontend. Browser sessions use Secure HttpOnly SameSite=Lax cookies; unrelated sites will not reliably share this session transport.

## 4. Configure the Expo app

Copy `mobile/.env.example` to **`mobile/.env.local`** and fill in:

```dotenv
EXPO_PUBLIC_AUTH_MODE=google
EXPO_PUBLIC_API_URL=http://localhost:8080/api/v1
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=YOUR_WEB_CLIENT_ID.apps.googleusercontent.com
```

Then restart Metro from `mobile/`:

```bash
npm run web
```

Open http://localhost:8081. Google mode protects the app until sign-in and campus profile setup are complete. Sign-in fetches the account's name, email, photo and registration. Returning users restore their session and profile; new users confirm campus details once. Profile → Edit campus details updates the backend; Sign out revokes the session.

To keep the current local preview without login, use `EXPO_PUBLIC_AUTH_MODE=demo` (the default when unset). The demo profile includes a Sign in with Google entry point, but no fake Google login is performed when configuration is missing.

## 5. Android and iOS

The native implementation uses **react-native-nitro-google-signin**: Android Credential Manager and the iOS Google SDK, as described in the [Expo authentication guide](https://docs.expo.dev/guides/google-authentication/). It requires a **development/production build**, not Expo Go. No Firebase backend is required.

- **Android:** create an Android OAuth client for package **`in.vitbuddy.app`** and the signing certificate's SHA-1. Add the development certificate and the Play App Signing certificate as appropriate. Keep the Web client ID in `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`; do not replace it with the Android ID. Native `configure()` supplies it explicitly, so `google-services.json` is not required.
- **iOS:** create an iOS OAuth client for bundle **`in.vitbuddy.app`**. Add its full ID as `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` in `.env.local`. `app.config.ts` adds the reversed client-ID URL scheme through the native sign-in config plugin. No manual edits to generated native projects are needed.
- Point `EXPO_PUBLIC_API_URL` at an API reachable from the phone. `localhost` means the phone itself; Android emulator host access usually uses `10.0.2.2`. Use your computer's LAN address or an HTTPS development endpoint for a real device.
- Produce an EAS development build (`eas build --profile development --platform android` or `ios`) using your project credentials. `mobile/eas.json` defines the development profile. Rebuild after changing OAuth IDs or native plugins.

Setup/API reference: [native SDK source and guide](https://github.com/react-native-nitro-google-sign-in/google-signin), [Google token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

### Local Android build over wireless ADB

User requested direct installation on an Android phone. The local SDK is available, including ADB outside the shell's PATH. Use its `platform-tools/adb` executable. Wireless debugging must be paired/connected; an existing trusted pairing may reconnect through mDNS without another pairing code. See [Android's wireless ADB instructions](https://developer.android.com/tools/adb#wireless).

Expo generates ignored `mobile/android/` through prebuild; never hand-edit it. The local phone build uses the generated debug certificate registered above. EAS/Play signing certificates will differ. The current user-directed npm start/android/ios commands explicitly target Expo Go and do not compile native projects; the commands below are retained for future native work, which is currently stopped.

From `mobile/`, with `ANDROID_HOME` pointing to the SDK and `VITBUDDY_DEVICE` set to the connected ADB serial:

```bash
"$ANDROID_HOME/platform-tools/adb" -s "$VITBUDDY_DEVICE" reverse tcp:8080 tcp:80
"$ANDROID_HOME/platform-tools/adb" -s "$VITBUDDY_DEVICE" reverse tcp:8086 tcp:8086

# Dedicated native development server; desktop web configuration stays unchanged.
EXPO_PUBLIC_API_URL=http://127.0.0.1:8080/api/v1 npx expo start --dev-client --localhost --port 8086

# Separate terminal; generate Android sources and build the connected ARM64 phone target.
EXPO_PUBLIC_API_URL=http://127.0.0.1:8080/api/v1 npx expo prebuild --platform android --no-install
cd android
EXPO_PUBLIC_API_URL=http://127.0.0.1:8080/api/v1 ./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a --max-workers=2 '-Dorg.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=1024m'
cd ..
"$ANDROID_HOME/platform-tools/adb" -s "$VITBUDDY_DEVICE" install -r android/app/build/outputs/apk/debug/app-debug.apk
"$ANDROID_HOME/platform-tools/adb" -s "$VITBUDDY_DEVICE" shell am start -W -a android.intent.action.VIEW -d 'exp+vitbuddy://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8086' -p in.vitbuddy.app
```

The API port mapping points phone port 8080 at the configured Docker API on computer port 80. Metro uses a separate port 8086. Generated debug manifests allow local HTTP; production deployments still require HTTPS. Keep the computer/API/Metro and ADB connection available for this development build. Reconnect and reapply reverse mappings after wireless debugging disconnects. The first build may install the NDK version required by the React Native template.

## Storage and domain checks

The Expo adapter keeps Google ID tokens in memory while exchanging them; the native Google SDK manages its own provider session. The Go service verifies Google's signature, expiry, issuer, client ID, verified email and Workspace domain before provisioning a user. The stable Google `sub` is bound uniquely; an email cannot overwrite an existing Google binding. New accounts provision wallet/gate rows transactionally. A Google login never lifts a ban or uses unverified pending passwords.

Native app refresh tokens live in Expo SecureStore. Web refresh tokens are HttpOnly cookies; access tokens stay in memory and are renewed with single-flight rotation (Web Locks also serialize tabs when available). No access/refresh/Google tokens or real-account profile fields are written into the demo AsyncStorage. Gate provisioning returned by login is currently discarded by the Expo login adapter; the gate screen remains a labeled demo.

## Verification commands

```bash
# backend/, with your test PostgreSQL URL
CC_DATABASE_URL='postgres://...' go test -p 1 ./...
go vet ./...
CC_DATABASE_URL='postgres://...' go test -race ./internal/auth

# mobile/
npm run typecheck
npm run lint
npm test
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/google-chrome npm run test:auth
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/google-chrome npm run test:e2e
```

All seven auth browser tests pass with mocked Google and API responses; they never bypass verification in application code or create a fake production session. They also cover a blocked sign-in window with recovery guidance and retry. The Go tests separately exercise actual signed-token validation and transactional PostgreSQL behavior. The local Web OAuth client is now configured and the real SDK/popup checked. A successful university-account exchange and native-device checks are still required.

For SDK 57, the auth browser fixture exports a separate web build with fake public configuration and serves it at `https://localhost:8084` using `scripts/auth-test-server.mjs`. Node and OpenSSL are required. A one-day self-signed certificate is generated only under ignored `.expo/auth-test-server/`; Playwright accepts it for the fixture without installing trust roots. Production transforms prevent development dotenv HMR from replacing the fixture environment with `.env.local`, while HTTPS preserves the application's production API URL check. This does not alter the active Expo Go mock preview or require Google credentials. All seven scenarios pass with this fixture after the downgrade.
