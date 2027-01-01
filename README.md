<p align="center"><img src="desktop/icon.png" width="128" alt="Flash Keep icon"></p>

<h1 align="center">Flash Keep</h1>

<p align="center">Offline, encrypted backups from your phone to drives you own.<br>No cloud, no account, no server.</p>

<p align="center">
  <a href="https://discord.gg/WUsvExr7zG"><img alt="Discord" src="https://img.shields.io/badge/Discord-Join-5865F2?style=for-the-badge&logo=discord&logoColor=white"></a>
  <a href="https://github.com/sponsors/oakdalem"><img alt="Sponsor" src="https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white"></a>
  <a href="https://github.com/oakdalem/FlashKeep/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/oakdalem/FlashKeep?style=for-the-badge&color=f7af31"></a>
  <a href="LICENSE"><img alt="Licence: GPL-3.0" src="https://img.shields.io/badge/Licence-GPL--3.0-blue?style=for-the-badge"></a>
</p>

A phone app for iOS and Android that backs up files and photos, encrypted, to drives plugged in by cable: flash drives, SD cards, SSDs, hard drives. Each drive keeps its own full copy, up to 10 older versions of every file, and a trash of 30, 60 or 90 days. No account, no network, no server.

<p align="center">
  <img src="docs/screenshots/phones.png" width="820" alt="Three screens of the phone app: the Vault with two drives and the files in the app, a file with its older copies on each drive, and a drive's trash">
</p>

**Documentation**

- [docs/GUIDE.md](docs/GUIDE.md): the user guide. Every part of the app, what never to forget, a new or lost phone, the computer app, building, and what to do when something goes wrong.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): for contributors. Requirements, where things live, procedures, the exact on-drive format, the encryption review.
- [docs/DECISIONS.md](docs/DECISIONS.md): why it works the way it does, and ideas turned down.

## Status

| App | Stage |
| --- | --- |
| Flash Keep Decrypt (Windows, Linux, macOS) | **Beta** |
| Flash Keep for iPhone | **Alpha** |
| Flash Keep for Android | **Alpha** |

The version number says the stage: 0.0.x is alpha, 0.1.x is beta, 1.0 is stable.

## Download

The Android APK and the computer apps are published on the [Releases page](https://github.com/oakdalem/FlashKeep/releases). The iPhone app is built from source (below). Everything can always be built from this repository.

## Drives that work

Anything the phone can read and write when it is plugged in by cable and that holds files and folders: flash drives, SD cards in a reader, SSDs, hard drives.

- Format the drive as exFAT.
- A hard drive may need its own power (a powered hub or enclosure); a phone often cannot run one by itself.
- There is no limit on the number of drives: as many as the phone shows at once can be plugged in through a hub.
- A drive is a folder chosen in the phone's own file picker. A network folder that shows up there can be chosen too, but that is untried: Flash Keep is made for drives on a cable and never connects to a network itself.

## What it does

- Backs up files, folders and the whole photo library to one drive at a time (several plugged-in drives can be done in a row with one tap); unchanged data is skipped, changed data is kept as an older version (you choose how many, 0 to 10 per file). A file you move to another folder or rename is recognised and not copied again.
- Photos and folders are never copied onto the phone: they are read from where they are, so a backup needs no extra space on the phone. The one exception is **Add → Files**: on iPhone a file picked on its own is always copied into the app, and on Android only when it is picked from another app, such as a cloud drive.
- To pick up files added to, changed or deleted in a folder, add that folder again: unchanged files are skipped. Photos are followed by themselves once **All photos** is added.
- A running backup can be stopped; the file being copied is finished first, and the next backup carries on from there.
- Encrypted with AES-256-GCM and a recovery key you can write down; chosen files or folders can be left readable.
- Trash on the drive: deleted files stay there for 30, 60 or 90 days (your choice, counted from the date recorded on the drive), then are deleted for good by hand or automatically, as you choose. The trash can also be emptied sooner by hand.
- Each drive keeps a spare copy of its list of files, used by itself if the list is ever damaged, so the trash and its dates are not lost. If both are unusable, the list can be rebuilt from the files on the drive.
- You choose what a drive hides besides file contents: file names, sizes, dates, any mix or none.
- Several phones can share the same drives: files another phone added can be added here or sent to the trash instead, and files it deleted wait for a Keep or Remove choice. Each drive carries its own short ID and the backup settings, so every phone that uses it (and a new phone replacing a lost one) can take them from the drive; the phones only need the same recovery key.
- Open files and older copies in the app, restore one file or many at once, and put photos and videos back into the Photos app.
- No account, no network, no server. Everything stays on the phone and the drives. Android still lists a network permission for the app, because the framework it is built on adds one to every app; Flash Keep has no code that uses it. The app opens empty: nothing is listed until you add files and a drive.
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

Reads a backup drive with your recovery key and saves readable copies to another folder. It never writes to the drive and never goes online (its Discord, GitHub and Sponsors links open in your browser). It can remember the key in the computer's own key store if you tick that box.

<p align="center">
  <img src="docs/screenshots/computer.png" width="560" alt="Flash Keep Decrypt on a computer, showing a drive's files inside their folders with two ticked to save">
</p>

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

## Help, bug reports and ideas

Joining the [Discord](https://discord.gg/WUsvExr7zG) is recommended: it is the place for bug reports, feature requests, questions and announcements. The Discord, GitHub and Sponsors links are also inside the apps (phone: the bottom of the **Drives** screen; computer: the top of the window).

## Free, and paid for by donations

Flash Keep is free and is not sold: no price, no subscription, no ads. It relies entirely on donations, through [GitHub Sponsors](https://github.com/sponsors/oakdalem).

- Bug fixes and small, obvious improvements continue regardless.
- A website and releases on the App Store and Google Play happen only if donations cover what they cost (domain, hosting, store fees).

## Licence

Flash Keep is free software under the [GNU General Public License, version 3](LICENSE). You may use, study, share and change it; a changed version you share must be published under the same licence. The name Flash Keep and its icon are not covered: a changed version must use another name.

## Contributing

Outside contributions (pull requests) are not being accepted for now.

To build or change your own copy, start with [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Checks: from `expo/`, `bun test`, `tsgo --noEmit` and `bun run lint`; from `desktop/`, `node --test`.
