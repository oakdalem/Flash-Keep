# Flash Keep

Flash Keep: a phone app (iPhone and Android, one app) that backs up files and photos, encrypted, to USB drives plugged in by cable. Each drive keeps its own full copy, 10 older versions of every file, and a trash of 30, 60 or 90 days.

**Documentation**

- [docs/GUIDE.md](docs/GUIDE.md): the owner's guide. How to use every part of the app, what never to forget, new or lost phone, the computer app, building, and what to do when something goes wrong.
- [docs/HISTORY.md](docs/HISTORY.md): what was decided, when and why, and the ideas turned down.
- [docs/HANDOFF.md](docs/HANDOFF.md): for whoever changes the code next, person or AI agent. Rules, where things live, procedures, the exact on-drive format, the encryption review.
- `AGENTS.md`: the architecture rules in short. `roadmap.md`: what is done and what was never tried on a real phone.

## What it does

- Backs up files, folders and the whole photo library to one drive per run; unchanged data is skipped, changed data is kept as an older copy (10 per file).
- Encrypted with AES-256-GCM and a recovery key you can write down; chosen files or folders can be left readable.
- Trash on the drive: deleted files stay there for 30, 60 or 90 days (your choice, counted from the date recorded on the drive), then are deleted for good by hand or automatically, as you choose.
- You choose what a drive hides besides file contents: file names, sizes, dates, any mix or none.
- Two phones can share the same drives: files the other phone added can be added here, and files it deleted wait for a Keep or Remove choice.
- Open files and older copies in the app, restore one file or many at once, and put photos and videos back into the Photos app.
- No account, no network, no server. Everything stays on the phone and the drives.
- iPhone and Android are the same app and share the same drives.
- Flash Keep Decrypt, a small computer app in `desktop/`, opens a drive without a phone (decrypt only, no backup).

## Build and install on Android (Linux)

Tools, all from Homebrew:

```sh
brew install git node openjdk@17 oven-sh/bun/bun
brew install --cask android-commandlinetools
```

Then, from the project folder:

```sh
./expo/build-apk.sh            # saves ~/FlashKeep.apk
./expo/build-apk.sh install    # also installs on a phone plugged in with USB debugging on
```

The first build takes 15 to 40 minutes and downloads several GB. Keep a copy of `~/.baykeep/baykeep.keystore`: newer builds only install over the app when signed with it. Do not uninstall the app from the phone: that erases the encryption key. Keep the recovery key on paper.

## Install on an iPhone (free Apple Account)

From the `expo` folder on a Mac with Xcode, Node.js and Bun:

```sh
bun install
npx expo run:ios --device --configuration Release
```

Repeat every 7 days.

## Flash Keep Decrypt (computer)

Reads a backup drive with your recovery key and saves readable copies to another folder. It never writes to the drive and never goes online. It can remember the key in the computer's own key store if you tick that box.

```sh
cd desktop
npx -y electron .          # run it from source (add --no-sandbox if Linux refuses)
./build.sh                 # Windows portable folder, macOS .app (both chips), Linux folder, in desktop/release/
./build-flatpak.sh         # Linux Flatpak; needs flatpak and flatpak-builder from your distribution
node cli.cjs <backup folder> <output folder>   # no window, needs only Node.js
```

## Encryption

AES-256-GCM from the operating system's own library, a random 256-bit key (your recovery key), a fresh random nonce for every 4 MB piece, and every piece tied to its file and place so a tampered copy is refused. File contents are always encrypted; names, sizes and dates are hidden when you switch that on. Update every phone and the computer app before switching it on. Details and known limits: `docs/HANDOFF.md`, "Encryption, reviewed".

## Continuing development

People or AI agents: start with [docs/HANDOFF.md](docs/HANDOFF.md), then `AGENTS.md` and `roadmap.md`. After any major or important change, update this file, `docs/GUIDE.md`, `docs/HISTORY.md` and `docs/HANDOFF.md` in the same change.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/492d3263-2778-48d0-9cc6-1a9ad5686c2e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.
