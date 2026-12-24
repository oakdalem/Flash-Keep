#!/usr/bin/env bash
# Builds and installs the Flatpak on Linux, and saves a single file you can copy: desktop/release/FlashKeepDecrypt.flatpak
# Needs flatpak and flatpak-builder from your distribution (they are not in Homebrew) and the Flathub remote:
#   flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
set -euo pipefail
cd "$(dirname "$0")"
./build.sh linux x64
flatpak-builder --user --install --install-deps-from=flathub --force-clean --repo=release/flatpak-repo \
  release/flatpak-build flatpak/app.flashkeep.Decrypt.yml
flatpak build-bundle release/flatpak-repo release/FlashKeepDecrypt.flatpak app.flashkeep.Decrypt
echo "Installed. Run: flatpak run app.flashkeep.Decrypt   (single file: $(pwd)/release/FlashKeepDecrypt.flatpak)"
