#!/usr/bin/env bash
# Build the BloodyWeather APK with size and speed in mind:
#   - Blood native code with --opt z --lto full (smaller than --release alone)
#   - R8 (from the Android build-tools D8 jar) shrinks the Java/DEX layer
#   - bridge.so compiled with -O2 and stripped, with unused sections removed
#   - APK zip uses -9, then zipalign and apksigner
#
# Needs the Blood Native checkout (BLOOD_NATIVE, default $HOME/blood-native),
# Blood 0.0.28, the Android SDK (platform android-36, build-tools 36.0.0,
# NDK 27.1.12297006) and JDK 21.
set -euo pipefail

here="$(cd "$(dirname "$0")/../.." && pwd)"
app_dir="$here/mobile"
bn="${BLOOD_NATIVE:-$HOME/blood-native}"
sdk="${ANDROID_HOME:-$HOME/android-tools/sdk}"
export ANDROID_HOME="$sdk"
export ANDROID_NDK_HOME="${ANDROID_NDK_HOME:-$sdk/ndk/27.1.12297006}"
export JAVA_HOME="${JAVA_HOME:-$HOME/android-tools/jdk21}"
export PATH="$HOME/.blood/bin:$HOME/.local/bin:$JAVA_HOME/bin:$sdk/platform-tools:$PATH"
bin="$(echo "$ANDROID_NDK_HOME"/toolchains/llvm/prebuilt/*/bin)"
export BLOOD_CC="${BLOOD_CC:-$bin/clang}"
export BLOOD_APP="$app_dir"
unset PLASMA_TRACE_PATH

tools="$sdk/build-tools/${BUILD_TOOLS:-36.0.0}"
platform="$sdk/platforms/android-36/android.jar"
out="$bn/.build/android"
lib="$out/apk/lib/arm64-v8a"
work="$out/project"
version="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$app_dir/plasma.json")"

source "$bn/standalone/identity.sh"

rm -rf "$out/apk" "$out/assets" "$out/res" "$out/res.zip" "$out/dex" "$out/classes"
mkdir -p "$lib" "$work/.blood-native" "$out/res/raw" "$out/assets" "$out/classes" "$out/dex"
"$bn/standalone/prepare.sh" "$work"
"$bn/standalone/android/qr.sh" "$out"
cp "$bn/standalone/android/ZXing-LICENSE.txt" "$out/assets/"

# 1. Blood native libraries: size-optimized with full LTO.
( cd "$out/layout" && blood build layout --release --opt z --lto full --rt-prefix bnl --emit cdylib --target android-arm64 -o "$lib/liblayout.so" )
( cd "$work" && blood build bn_host --release --opt z --lto full --emit cdylib --target android-arm64 -o "$lib/libbloodapp.so" )

# 2. JNI bridge and layout adapter: optimized, stripped, unused sections removed.
"$bin/clang" --target=aarch64-linux-android28 -I"$bn/packages/blood-native/ios" -I"$bn/standalone/layout" \
  -O2 -fPIC -shared -ffunction-sections -fdata-sections \
  -Wl,-z,max-page-size=16384 -Wl,--gc-sections -Wl,--strip-all \
  "$bn/standalone/android/bridge.c" "$bn/standalone/layout/adapter.c" \
  -Wl,--no-undefined -L"$lib" -lbloodapp -llayout -lm -llog -o "$lib/libbloodnative.so"

# 3. Manifest, permissions and icon from plasma.json.
python3 "$bn/standalone/package.py" android "$app_dir" "$out"
mv "$out/AndroidManifest.xml" "$out/profile.xml"
manifest="$out/profile.xml"
if [ -f "$app_dir/icon.png" ]; then
  mkdir -p "$out/res/mipmap-xxxhdpi"
  cp "$app_dir/icon.png" "$out/res/mipmap-xxxhdpi/ic_launcher.png"
  "$tools/aapt2" compile --dir "$out/res" -o "$out/res.zip"
fi
sed -e "s/android:scheme=\"bloodtour\"/android:scheme=\"$scheme\"/" \
    -e "s/android:label=\"Blood Tour\"/android:label=\"${slug:-Blood Tour}\"/" \
    -e 's/<application /<application android:icon="@mipmap\/ic_launcher" /' \
    "$manifest" > "$out/AndroidManifest.xml"

# 4. Java sources and zxing. R8 keeps every app class (JNI and reflection)
#    and removes unreachable zxing classes, so the DEX is about 3x smaller.
"$tools/aapt2" link -I "$platform" --manifest "$out/AndroidManifest.xml" \
  --rename-manifest-package "$android_id" -A "$out/assets" \
  -R "$out/res.zip" --auto-add-overlay -0 mp4 -o "$out/unsigned.apk"
javac --release 11 -classpath "$platform:$out/zxing.jar" -d "$out/classes" \
  "$bn"/standalone/android/src/dev/bloodnative/tour/*.java
jar cf "$out/classes.jar" -C "$out/classes" .
cat > "$out/shrink.pro" <<'RULES'
-keep class dev.bloodnative.tour.** { *; }
-dontwarn com.google.zxing.**
RULES
java -cp "$tools/lib/d8.jar" com.android.tools.r8.R8 --release \
  --lib "$platform" --min-api 28 --pg-conf "$out/shrink.pro" \
  --output "$out/dex" "$out/classes.jar" "$out/zxing.jar"
cp "$out/dex"/classes*.dex "$out/apk/"

# 5. Package, align, sign. The main APK stores the native libs compressed
#    (extractNativeLibs is true), so zip -9 cuts download size further.
( cd "$out/apk" && zip -q -9 -r "$out/unsigned.apk" classes*.dex lib )
"$tools/zipalign" -f 4 "$out/unsigned.apk" "$out/aligned.apk"
key="$out/debug.keystore"
if [ ! -f "$key" ]; then
  keytool -genkeypair -keystore "$key" -alias tour -storepass android -keypass android -keyalg RSA -validity 3650 -dname "CN=Tour Debug"
fi
"$tools/apksigner" sign --ks "$key" --ks-pass pass:android --out "$out/Tour.apk" "$out/aligned.apk"
"$tools/apksigner" verify "$out/Tour.apk"

# 6. Publish the artifact and its checksum under mobile/build.
mkdir -p "$app_dir/build"
artifact="$app_dir/build/BloodyWeather-$version.apk"
cp "$out/Tour.apk" "$artifact"
( cd "$app_dir/build" && sha256sum "BloodyWeather-$version.apk" > "BloodyWeather-$version.apk.sha256" )
echo "APK: $artifact ($(stat -c %s "$artifact") bytes)"
echo "libbloodapp.so: $(stat -c %s "$lib/libbloodapp.so") bytes; classes.dex: $(stat -c %s "$out/apk/classes.dex") bytes"
echo "SHA-256: $(cut -d' ' -f1 "$artifact.sha256")"
