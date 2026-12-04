#!/bin/bash
# Manual APK build VharComic (rilis 1.1-prototype, promosi Dev 0.5-dev).
# Alasan: Gradle tidak bisa jalan di VM ini karena komunikasi klien<->daemon
# Gradle memakai TCP loopback, dan sandbox memblokir TCP untuk proses Java.
# Build ini hanya memakai tool CLI SDK (aapt2/javac/d8/zipalign/apksigner)
# yang tidak butuh jaringan sama sekali. Diadaptasi dari ~/workspace/muse-webview/build.sh.
set -e
cd "$(dirname "$0")"

SDK="$HOME/workspace/android-sdk"
BT="$SDK/build-tools/34.0.0"
ANDROID_JAR="$SDK/platforms/android-34/android.jar"
export JAVA_HOME="$HOME/workspace/jdk17"
export PATH="$JAVA_HOME/bin:$PATH"

APP="app/src/main"
BUILD="build"
OUT="VharComic-1.1-prototype-armeabi-v7a.apk"

rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex"

echo "== 0. cek sintaks JS =="
node --check "$APP/assets/app/app.js"

echo "== 1. aapt2 compile (resources) =="
"$BT/aapt2" compile --dir "$APP/res" -o "$BUILD/compiled.zip"

echo "== 2. aapt2 link (APK + R.java + assets) =="
"$BT/aapt2" link -I "$ANDROID_JAR" \
  --manifest "$APP/AndroidManifest.xml" \
  -o "$BUILD/app-unaligned.apk" \
  -R "$BUILD/compiled.zip" \
  -A "$APP/assets" \
  --java "$BUILD/gen" \
  --auto-add-overlay

echo "== 3. javac =="
javac -encoding UTF-8 --release 8 -cp "$ANDROID_JAR" -d "$BUILD/classes" \
  "$APP/java/id/vharasc/comic/MainActivity.java" \
  "$BUILD/gen/id/vharasc/comic/R.java"

echo "== 4. d8 (class -> dex) =="
(cd "$BUILD/classes" && jar --create --file ../classes.jar .)
"$BT/d8" --lib "$ANDROID_JAR" --min-api 21 \
  --output "$BUILD/dex" "$BUILD/classes.jar"

echo "== 5. tambah classes.dex ke APK =="
(cd "$BUILD/dex" && zip -q "../app-unaligned.apk" classes.dex)

echo "== 6. zipalign =="
"$BT/zipalign" -f 4 "$BUILD/app-unaligned.apk" "$BUILD/app-aligned.apk"

echo "== 7. apksigner =="
# Keystore yang sama dengan aplikasi Hero (sertifikat sama, konsisten).
"$BT/apksigner" sign \
  --ks vharanime-release.keystore --ks-pass pass:${KEYSTORE_PASS} \
  --key-pass pass:${KEYSTORE_PASS} \
  --out "$OUT" "$BUILD/app-aligned.apk"

echo "== 8. verifikasi signature =="
"$BT/apksigner" verify --verbose "$OUT"

echo "== 9. badging =="
"$BT/aapt2" dump badging "$OUT" | grep -E "package:|application-label|sdkVersion|targetSdkVersion|launchable-activity"

echo "OK: $OUT"
ls -la "$OUT"
sha256sum "$OUT"
