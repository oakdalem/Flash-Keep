#!/usr/bin/env bash
# Packages Flash Keep Decrypt for Windows, macOS and Linux into desktop/release/. Needs only Node.js.
#   ./build.sh                 all of them
#   ./build.sh linux x64       one of: win32 x64 | darwin arm64 | darwin x64 | linux x64
# Nothing is installed: each result is a folder (or .app) that runs where it is. They are unsigned.
set -euo pipefail
cd "$(dirname "$0")"
version="${ELECTRON_VERSION:-$(npm view electron version)}"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
cp package.json main.cjs preload.cjs core.cjs index.html renderer.js icon.png "$stage/"

one() {
  npx -y @electron/packager "$stage" FlashKeepDecrypt --platform="$1" --arch="$2" \
    --electron-version="$version" --out=release --overwrite --icon="$(pwd)/icon"
  if [ "$1" = linux ]; then
    # Unpacked Linux builds often cannot use Chromium's own sandbox; the app only ever loads its own files.
    printf '#!/bin/sh\nexec "$(dirname "$(readlink -f "$0")")/FlashKeepDecrypt" --no-sandbox "$@"\n' > "release/FlashKeepDecrypt-linux-$2/flashkeep-decrypt.sh"
    chmod +x "release/FlashKeepDecrypt-linux-$2/flashkeep-decrypt.sh"
  fi
}
if [ $# -ge 2 ]; then one "$1" "$2"; else
  one win32 x64; one darwin arm64; one darwin x64; one linux x64
fi
echo "Done: $(pwd)/release"
