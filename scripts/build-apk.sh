#!/usr/bin/env bash
# Builds the web app, syncs it into the Capacitor Android project and assembles a debug APK.
# Usage: scripts/build-apk.sh [backend-url]    (default: http://<this machine's LAN IP>:4000)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API_URL="${1:-http://$(hostname -I 2>/dev/null | awk '{print $1}'):4000}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
if [ -z "${JAVA_HOME:-}" ] && [ -d /usr/lib/jvm/java-21-openjdk-amd64 ]; then export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64; fi

echo "▶ Building web app (API default: $API_URL — changeable in the app under Settings → Server address)"
VITE_API_BASE_URL="$API_URL" npm run build -w @matruraksha/web

echo "▶ Syncing Capacitor Android project"
cd "$ROOT/apps/mobile"
npx cap sync android
echo "sdk.dir=$ANDROID_HOME" > android/local.properties

echo "▶ Assembling debug APK"
cd android
./gradlew assembleDebug --no-daemon
APK="$ROOT/apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk"
mkdir -p "$ROOT/dist"
cp "$APK" "$ROOT/dist/MatruRaksha-debug.apk"
echo "✔ APK: $APK"
echo "✔ Copy: $ROOT/dist/MatruRaksha-debug.apk"
