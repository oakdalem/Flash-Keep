#!/usr/bin/env bash
# Builds Flash Keep's Android install file (APK) on Linux or macOS and saves it as ~/FlashKeep.apk.
#   ./build-apk.sh           build only
#   ./build-apk.sh install   build, then install on the phone plugged in by USB (USB debugging on)
# Tools (shown with Homebrew; any install works when JAVA_HOME and ANDROID_HOME are set):  brew install node openjdk@17 oven-sh/bun/bun && brew install --cask android-commandlinetools
# See docs/DEVELOPMENT.md, "Building the Android app".
set -euo pipefail
cd "$(dirname "$0")"

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing: $1. $2" >&2; exit 1; }; }
need node "Run: brew install node"
need bun "Run: brew install oven-sh/bun/bun"

# Java 17 and the Android tools, found in Homebrew when the usual variables are not set.
if [ -z "${JAVA_HOME:-}" ] && command -v brew >/dev/null 2>&1; then
  jdk="$(brew --prefix openjdk@17 2>/dev/null || true)/libexec"
  [ -x "$jdk/bin/java" ] || jdk="$jdk/openjdk.jdk/Contents/Home"
  [ -x "$jdk/bin/java" ] && export JAVA_HOME="$jdk"
fi
if [ -z "${ANDROID_HOME:-}" ]; then
  if [ -d "$HOME/Android/Sdk" ]; then export ANDROID_HOME="$HOME/Android/Sdk"
  elif command -v brew >/dev/null 2>&1; then export ANDROID_HOME="$(brew --prefix)/share/android-commandlinetools"
  fi
fi
[ -n "${JAVA_HOME:-}" ] || { echo "Java 17 not found. Run: brew install openjdk@17" >&2; exit 1; }
[ -d "${ANDROID_HOME:-/nonexistent}" ] || { echo "Android tools not found. Run: brew install --cask android-commandlinetools" >&2; exit 1; }
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
need sdkmanager "Run: brew install --cask android-commandlinetools"

echo "== Android licences and adb (the build downloads the rest by itself) =="
yes 2>/dev/null | sdkmanager --licenses >/dev/null || true
sdkmanager "platform-tools" >/dev/null

echo "== App code =="
bun install
npx expo prebuild --platform android --no-install

echo "== Building (the first time takes 15 to 40 minutes) =="
# arm64 only: every phone from the last several years. Remove the -P line's value for older 32-bit phones.
(cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a)

# Signed with your own key, kept outside the project. A newer build only installs over an older one when the key is
# the same, and uninstalling the app erases its encryption key, so keep a copy of this file somewhere safe.
keystore="$HOME/.flashkeep/flashkeep.keystore"
if [ ! -f "$keystore" ]; then
  mkdir -p "$HOME/.flashkeep"
  keytool -genkeypair -keystore "$keystore" -storepass flashkeep -keypass flashkeep -alias flashkeep \
    -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=Flash Keep"
  echo "Made your signing key: $keystore  (keep a copy of it)"
fi
apksigner="$(ls "$ANDROID_HOME"/build-tools/*/apksigner | sort -V | tail -n 1)"
# --v4-signing-enabled false: no extra FlashKeep.apk.idsig file beside the APK; that file only speeds up adb installs.
"$apksigner" sign --v4-signing-enabled false --ks "$keystore" --ks-pass pass:flashkeep --ks-key-alias flashkeep \
  --out "$HOME/FlashKeep.apk" android/app/build/outputs/apk/release/app-release.apk
echo "Done: $HOME/FlashKeep.apk"

if [ "${1:-}" = "install" ]; then
  adb install -r "$HOME/FlashKeep.apk"
  echo "Installed on the phone."
fi
