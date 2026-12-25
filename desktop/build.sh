#!/usr/bin/env bash
# Packages Flash Keep Decrypt into desktop/release/, one thing to download per system:
#   FlashKeepDecrypt.exe        Windows (64-bit): a single file, nothing to install
#   FlashKeepDecrypt.AppImage   Linux (64-bit): a single file, nothing to install
#   FlashKeepDecrypt.app        macOS on Apple chips (M1 and later)
#
#   ./build.sh                  all three
#   ./build.sh windows|linux|mac   just one
#
# Runs on Linux or macOS. Needs Node.js and curl, plus 7-Zip for Windows (`7z`, `7zz` or `7za`; brew install
# sevenzip) and `mksquashfs` for Linux (brew install squashfs, or the squashfs-tools package). They are unsigned.
set -euo pipefail
cd "$(dirname "$0")"
here="$(pwd)"
version="${ELECTRON_VERSION:-$(npm view electron version)}"
# The two small, well-known pieces that turn a folder into a single file. Fetched once into release/.cache.
SFX_URL="https://www.7-zip.org/a/lzma2501.7z"   # 7-Zip's own self-extracting module (bin/7zSD.sfx)
RUNTIME_URL="https://github.com/AppImage/type2-runtime/releases/download/continuous/runtime-x86_64"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p release/.cache "$work/src"
cp package.json main.cjs preload.cjs core.cjs index.html renderer.js icon.png "$work/src/"

need() { for c in "$@"; do if command -v "$c" >/dev/null; then echo "$c"; return; fi; done; return 1; }

pack() {  # pack <platform> <arch>  ->  $work/out/FlashKeepDecrypt-<platform>-<arch>/
  npx -y @electron/packager "$work/src" FlashKeepDecrypt --platform="$1" --arch="$2" \
    --electron-version="$version" --out="$work/out" --overwrite --icon="$here/icon"
}

windows() {
  local zip; zip="$(need 7z 7zz 7za)" || { echo "Skipping Windows: 7-Zip is not installed (brew install sevenzip)"; return; }
  pack win32 x64
  [ -f release/.cache/7zSD.sfx ] || {
    curl -fsSL -o "$work/lzma.7z" "$SFX_URL"
    "$zip" e -y -o"release/.cache" "$work/lzma.7z" bin/7zSD.sfx >/dev/null
  }
  # The single file is 7-Zip's self-extracting module + a two-line note + the app folder as a 7z archive.
  # Opening it unpacks the app to a temporary folder, runs it, and removes the folder when the app closes.
  # The icon and name, and a note telling Windows this is an ordinary app that needs no administrator rights.
  printf '%s' '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo></assembly>' > "$work/manifest.xml"
  npx -y resedit-cli --in release/.cache/7zSD.sfx --out "$work/sfx.exe" --icon "1,$here/icon.ico" \
    --raw2 "manifest,1,@$work/manifest.xml" --product-name "Flash Keep Decrypt" --file-description "Flash Keep Decrypt"
  printf ';!@Install@!UTF-8!\nTitle="Flash Keep Decrypt"\nProgress="yes"\nRunProgram="FlashKeepDecrypt.exe"\n;!@InstallEnd@!\n' > "$work/sfx.txt"
  (cd "$work/out/FlashKeepDecrypt-win32-x64" && "$zip" a -t7z -m0=lzma2 -mx=7 -mf=off "$work/app.7z" . >/dev/null)
  cat "$work/sfx.exe" "$work/sfx.txt" "$work/app.7z" > release/FlashKeepDecrypt.exe
  echo "Made release/FlashKeepDecrypt.exe"
}

linux() {
  need mksquashfs >/dev/null || { echo "Skipping Linux: mksquashfs is not installed (brew install squashfs)"; return; }
  pack linux x64
  [ -f release/.cache/runtime-x86_64 ] || curl -fsSL -o release/.cache/runtime-x86_64 "$RUNTIME_URL"
  local dir="$work/AppDir"
  mkdir -p "$dir"
  mv "$work/out/FlashKeepDecrypt-linux-x64" "$dir/app"
  cp icon.png "$dir/flashkeep-decrypt.png"
  cp icon.png "$dir/.DirIcon"
  cat > "$dir/flashkeep-decrypt.desktop" <<'D'
[Desktop Entry]
Type=Application
Name=Flash Keep Decrypt
Comment=Open Flash Keep backup drives and save readable copies
Exec=FlashKeepDecrypt
Icon=flashkeep-decrypt
Terminal=false
Categories=Utility;
D
  # Chromium's own sandbox cannot start from inside an AppImage on many systems; the app only ever loads its own files.
  printf '#!/bin/sh\nexec "$(dirname "$(readlink -f "$0")")/app/FlashKeepDecrypt" --no-sandbox "$@"\n' > "$dir/AppRun"
  chmod +x "$dir/AppRun"
  mksquashfs "$dir" "$work/app.squashfs" -root-owned -noappend -comp zstd -quiet -no-progress
  cat release/.cache/runtime-x86_64 "$work/app.squashfs" > release/FlashKeepDecrypt.AppImage
  chmod +x release/FlashKeepDecrypt.AppImage
  echo "Made release/FlashKeepDecrypt.AppImage"
}

mac() {
  pack darwin arm64
  rm -rf release/FlashKeepDecrypt.app
  mv "$work/out/FlashKeepDecrypt-darwin-arm64/FlashKeepDecrypt.app" release/
  echo "Made release/FlashKeepDecrypt.app"
}

case "${1:-all}" in
  windows) windows ;; linux) linux ;; mac) mac ;;
  all) windows; linux; mac ;;
  *) echo "Usage: ./build.sh [windows|linux|mac]"; exit 2 ;;
esac
echo "Done: $here/release"
