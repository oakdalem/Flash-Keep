# SafeSync Storage

Baykeep: a phone app (Android, earlier iPhone) that backs up files and photos, encrypted, to USB drives plugged in by cable. Each drive keeps its own full copy, 10 older versions of every file, and a 90-day trash.

## What it does

- Backs up files, folders and the whole photo library to one drive per run; unchanged data is skipped, changed data is kept as an older copy (10 per file).
- Encrypted with AES-256-GCM and a recovery key you can write down; chosen files or folders can be left readable.
- Trash on the drive: deleted files stay there and can be deleted for good only by hand, 90 days after the date recorded on the drive.
- Two phones can share the same drives: files the other phone added can be added here, and files it deleted wait for a Keep or Remove choice.
- Open files and older copies in the app, restore one file or many at once, and put photos and videos back into the Photos app.
- No account, no network, no server. Everything stays on the phone and the drives.

## Build and install on Android (Linux)

Tools, all from Homebrew:

```sh
brew install git node openjdk@17 oven-sh/bun/bun
brew install --cask android-commandlinetools
```

Then, from the project folder:

```sh
./expo/build-apk.sh            # saves ~/Baykeep.apk
./expo/build-apk.sh install    # also installs on a phone plugged in with USB debugging on
```

The first build takes 15 to 40 minutes and downloads several GB. Keep a copy of `~/.baykeep/baykeep.keystore`: newer builds only install over the app when signed with it. Do not uninstall the app from the phone: that erases the encryption key. Keep the recovery key on paper.

## Install on an iPhone (free Apple Account, no longer developed)

From the `expo` folder on a Mac with Xcode, Node.js and Bun:

```sh
bun install
npx expo run:ios --device --configuration Release
```

Repeat every 7 days.

## Continuing development

People or AI agents: start with [docs/HANDOFF.md](docs/HANDOFF.md), then `AGENTS.md` and `roadmap.md`.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/492d3263-2778-48d0-9cc6-1a9ad5686c2e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
