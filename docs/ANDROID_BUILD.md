# Android Build

## Prerequisites
JDK 21, Android SDK (platform 36 + build-tools), `ANDROID_HOME` (default `~/Android/Sdk`). Gradle is provided by the wrapper.

## Debug APK (one command)
```bash
npm install
bash scripts/build-apk.sh http://<backend-LAN-IP>:4000
```
Steps performed: `vite build` (with the backend URL baked in as default) → `cap sync android` → `./gradlew assembleDebug`.

**Output:** `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` (also copied to `dist/MatruRaksha-debug.apk`).

Install: `adb install -r dist/MatruRaksha-debug.apk` or copy the file to the phone.
Debug builds allow plain-HTTP to a LAN backend (`src/debug/AndroidManifest.xml`); start the backend with `npm run dev:backend` on the same Wi-Fi. The server address can be changed in the app: Settings → Server address.

## Signed release APK / AAB
1. Create a keystore (once, keep it safe — losing it means you can't update the app):
   ```bash
   keytool -genkeypair -v -keystore matruraksha-release.jks -alias matruraksha -keyalg RSA -keysize 4096 -validity 10000
   ```
2. Create `apps/mobile/android/keystore.properties` (git-ignored):
   ```
   storeFile=/absolute/path/matruraksha-release.jks
   storePassword=…
   keyAlias=matruraksha
   keyPassword=…
   ```
3. Build with an **HTTPS** backend URL (release builds block cleartext):
   ```bash
   VITE_API_BASE_URL=https://api.example.org npm run build -w @matruraksha/web
   cd apps/mobile && npx cap sync android && cd android
   ./gradlew assembleRelease      # → app/build/outputs/apk/release/app-release.apk
   ./gradlew bundleRelease        # → app/build/outputs/bundle/release/app-release.aab (Play Store)
   ```
4. Bump `versionCode`/`versionName` in `android/app/build.gradle` for every release.

## Firebase push (optional)
Place `google-services.json` in `apps/mobile/android/app/`, build the web app with `VITE_PUSH_ENABLED=true`, and set `FCM_SERVICE_ACCOUNT_FILE` on the backend. Without it the app works (in-app alerts + SMS).

## Native code
`android/app/src/main/java/org/matruraksha/app/`
- `MainActivity.kt` — registers the local plugin
- `sos/MatruSosPlugin.kt` — JS bridge (capabilities, SMS permission, sendSos, getSosStatus, stopSos, dial, openSmsComposer, battery settings)
- `sos/SosSmsService.kt` — short foreground service: sends multipart SMS, retries failures (20 s, up to 3), persists state
- `sos/SmsResultReceiver.kt` — sent / delivery-report callbacks
- `sos/SosStore.kt`, `SosModels.kt`, `SosEvents.kt`
- JVM unit tests: `app/src/test/.../SosRulesTest.kt` (`./gradlew testDebugUnitTest`)

## Play Store policy note
`SEND_SMS` is a restricted permission on Google Play. Either apply for the permissions-declaration exception (emergency/SOS use case) or remove it for Play builds — the app then uses the SMS-composer fallback (no permission). Sideloaded / government MDM distribution can keep direct SMS.
