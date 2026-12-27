<p align="center"><img src="desktop/icon.png" width="128" alt="Flash Keep icon"></p>

# Flash Keep

A phone app for iOS and Android that backs up files and photos, encrypted, to USB drives plugged in by cable. Each drive keeps its own full copy, up to 10 older versions of every file, and a trash of 30, 60 or 90 days. No account, no network, no server.

**Documentation**

- [docs/GUIDE.md](docs/GUIDE.md): the user guide. Every part of the app, what never to forget, a new or lost phone, the computer app, building, and what to do when something goes wrong.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): for contributors. Requirements, where things live, procedures, the exact on-drive format, the encryption review.
- [docs/DECISIONS.md](docs/DECISIONS.md): why it works the way it does, and ideas turned down.
- `AGENTS.md`: the architecture rules in short. `roadmap.md`: what is done and what has not been tried on real hardware.

## Status

| App | Stage |
| --- | --- |
| Flash Keep Decrypt (Windows, Linux, macOS) | **Stable** |
| Flash Keep for iPhone | **Alpha**, tested intensively on a real iPhone |
| Flash Keep for Android | **Alpha**, limited testing so far |

While the phone apps are in alpha, try a small file first and do not make Flash Keep the only copy of anything. What has and has not been tried on real hardware is listed at the end of the [development guide](docs/DEVELOPMENT.md).

## Download

From version 1 on, the Android APK and the computer apps are published on the [Releases page](https://github.com/oakdalem/Flash-Keep/releases). The iPhone app is built from source (below). Everything can always be built from this repository.

## Help, bug reports and ideas

Joining the [Discord](https://discord.gg/WUsvExr7zG) is recommended: it is the place for bug reports, feature requests, questions and announcements. Both links are also inside the apps (phone: **Drives** → **About and help**; computer: the top bar).

## Free, and paid for by donations

Flash Keep is free and is not sold: no price, no subscription, no ads. It relies entirely on donations.

- Bug fixes and small, obvious improvements continue regardless.
- A website and releases on the App Store and Google Play happen only if donations cover what they cost (domain, hosting, store fees).

## What it does

- Backs up files, folders and the whole photo library to one drive per run; unchanged data is skipped, changed data is kept as an older version (you choose how many, 0 to 10 per file).
- Encrypted with AES-256-GCM and a recovery key you can write down; chosen files or folders can be left readable.
- Trash on the drive: deleted files stay there for 30, 60 or 90 days (your choice, counted from the date recorded on the drive), then are deleted for good by hand or automatically, as you choose.
- You choose what a drive hides besides file contents: file names, sizes, dates, any mix or none.
- Several phones can share the same drives: files another phone added can be added here, and files it deleted wait for a Keep or Remove choice. Each drive carries its own short ID and the backup settings, so every phone that uses it (and a new phone replacing a lost one) can take them from the drive; the phones only need the same recovery key.
- Open files and older copies in the app, restore one file or many at once, and put photos and videos back into the Photos app.
- No account, no network, no server. Everything stays on the phone and the drives. The app opens empty: nothing is listed until you add files and a drive.
- iPhone and Android are the same app and share the same drives.
- Flash Keep Decrypt, a small computer app in `desktop/`, opens a drive without a phone (decrypt only, no backup).

## Build and install on Android (Linux or macOS)

You need Git, Node.js, Bun, Java 17 or newer and the Android command-line tools. With Homebrew:

```sh
brew install git node openjdk@17 oven-sh/bun/bun
brew install --cask android-commandlinetools
```

Installed another way, set `JAVA_HOME` and `ANDROID_HOME`. Then, from the project folder:

```sh
./expo/build-apk.sh            # saves ~/FlashKeep.apk
./expo/build-apk.sh install    # also installs on a phone plugged in with USB debugging on
```

The first build takes 15 to 40 minutes and downloads several GB. Keep a copy of `~/.flashkeep/flashkeep.keystore`: newer builds only install over the app when signed with it. Do not uninstall the app from the phone before writing down the recovery key: uninstalling erases the encryption key.

## Build and install on an iPhone (macOS with Xcode)

From the `expo` folder, with Node.js and Bun:

```sh
bun install
npx expo run:ios --device --configuration Release
```

With a free Apple Account the app runs for 7 days and is then rebuilt; your data stays.

## Flash Keep Decrypt (computer)

Reads a backup drive with your recovery key and saves readable copies to another folder. It never writes to the drive and never goes online (its Discord and GitHub buttons open in your browser). It can remember the key in the computer's own key store if you tick that box.

```sh
cd desktop
npx -y electron .          # run it from source (add --no-sandbox if Linux refuses)
./build.sh                 # all three, in desktop/release/: FlashKeepDecrypt.exe, .AppImage and .app
./build.sh windows         # or just one: windows | linux | mac
node cli.cjs <backup folder> <output folder>   # no window, needs only Node.js
```

One download per system: a single `.exe` for Windows, a single `.AppImage` for Linux, and a `.app` for Macs with an Apple chip. `build.sh` runs on Linux or macOS and needs Node.js and curl, plus 7-Zip for the Windows file (`brew install sevenzip`) and `mksquashfs` for the Linux file (`brew install squashfs`); it skips the one whose tool is missing.

## Encryption

AES-256-GCM from the operating system's own library, a random 256-bit key (your recovery key), a fresh random nonce for every 4 MB piece, and every piece tied to its file and place so a tampered copy is refused. File contents are always encrypted; names, sizes and dates are hidden when you switch that on. Keep every phone and the computer app on the same version before switching it on. Details and known limits: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), "Encryption, reviewed".

## Licence

Flash Keep is free software under the [GNU General Public License, version 3](LICENSE). You may use, study, share and change it; a changed version you share must be published under the same licence. The name Flash Keep and its icon are not covered: a changed version must use another name.

## Contributing

Start with [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). After any major or important change, update this file and the three files in `docs/` in the same change.

Checks: from `expo/`, `bun test`, `tsgo --noEmit` and `bun run lint`; from `desktop/`, `node --test`.

Built with [Lovable](https://lovable.dev).
