<p align="center"><img src="desktop/icon.png" width="128" alt="Flash Keep icon"></p>

<h1 align="center">Flash Keep</h1>

<p align="center">Offline, encrypted backups from your phone to drives you own.<br>No cloud, no account, no server.</p>

<p align="center">
  <a href="https://discord.gg/WUsvExr7zG"><img alt="Discord" src="https://img.shields.io/badge/Discord-Join-5865F2?style=for-the-badge&logo=discord&logoColor=white"></a>
  <a href="https://github.com/sponsors/oakdalem"><img alt="Sponsor" src="https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white"></a>
  <a href="https://github.com/oakdalem/FlashKeep/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/oakdalem/FlashKeep?style=for-the-badge&color=f7af31"></a>
  <a href="LICENSE"><img alt="Licence: GPL-3.0" src="https://img.shields.io/badge/Licence-GPL--3.0-blue?style=for-the-badge"></a>
</p>

A phone app for iOS and Android that backs up files and photos, encrypted, to drives plugged in by cable. Each drive keeps its own full copy, older versions of every file, and a trash.

<p align="center">
  <img src="docs/screenshots/phones.png" width="820" alt="Three screens of the phone app: the Vault with two drives and the files in the app, a file with its older copies on each drive, and a drive's trash">
</p>

## What it does

- Backs up photos, folders and files to any drive the phone can read by cable: flash drives, SD cards, SSDs, hard drives (exFAT).
- Skips what has not changed and keeps up to 10 older versions of what has.
- Encrypts with AES-256-GCM and a recovery key you write down.
- Keeps deleted files in a trash on the drive for 30, 60 or 90 days.
- Takes no extra space on the phone: photos and folders are read where they are.
- iPhone and Android share the same drives, and any number of phones and drives can be used together.
- Flash Keep Decrypt opens a drive on a computer when no phone is at hand.

A backup session: **Add → All photos**, **Add → A folder**, plug in a drive, **Back up**. Everything else is in the [user guide](docs/GUIDE.md).

## Documentation

- [User guide](docs/GUIDE.md): every part of the app, drives that work, a new or lost phone, the computer app, and what to do when something goes wrong.
- [Development guide](docs/DEVELOPMENT.md): building, where things live, the on-drive format, the encryption review.
- [Design decisions](docs/DECISIONS.md): why it works the way it does.

## Status

| App | Stage |
| --- | --- |
| Flash Keep Decrypt (Windows, Linux, macOS) | **Beta** |
| Flash Keep for iPhone | **Alpha** |
| Flash Keep for Android | **Alpha** |

The version number says the stage: 0.0.x is alpha, 0.1.x is beta, 1.0 is stable.

## Download

The Android APK and the computer apps are on the [Releases page](https://github.com/oakdalem/FlashKeep/releases). The iPhone app is built from source.

## Build from source

Tools, first-time setup and what to keep safe are in the user guide, under [Building the phone app](docs/GUIDE.md#building-the-phone-app).

```sh
./expo/build-apk.sh                                           # Android: saves ~/FlashKeep.apk
cd expo && bun install && npx expo run:ios --device --configuration Release   # iPhone, on a Mac with Xcode
cd desktop && ./build.sh                                      # computer app: .exe, .AppImage and .app
```

## Flash Keep Decrypt (computer)

Reads a backup drive with your recovery key and saves readable copies to another folder. It never writes to the drive and never goes online. More in the user guide, under [Flash Keep Decrypt](docs/GUIDE.md#flash-keep-decrypt-the-computer-app).

<p align="center">
  <img src="docs/screenshots/computer.png" width="560" alt="Flash Keep Decrypt on a computer, showing a drive's files inside their folders with two ticked to save">
</p>

## Encryption

AES-256-GCM from the operating system's own library, with a random 256-bit key. Details and known limits are in the development guide, under [Encryption, reviewed](docs/DEVELOPMENT.md#encryption-reviewed).

## Help, bug reports and ideas

The [Discord](https://discord.gg/WUsvExr7zG) is the place for bug reports, feature requests, questions and announcements.

## Free, and paid for by donations

Flash Keep is free and is not sold: no price, no subscription, no ads. It relies entirely on donations, through [GitHub Sponsors](https://github.com/sponsors/oakdalem).

- Bug fixes and small, obvious improvements continue regardless.
- A website and releases on the App Store and Google Play happen only if donations cover what they cost (domain, hosting, store fees).

## Licence

Flash Keep is free software under the [GNU General Public License, version 3](LICENSE). You may use, study, share and change it; a changed version you share must be published under the same licence. The name Flash Keep and its icon are not covered: a changed version must use another name.

## Contributing

Outside contributions (pull requests) are not being accepted for now.

To build or change your own copy, start with [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Checks: from `expo/`, `bun test`, `tsgo --noEmit` and `bun run lint`; from `desktop/`, `node --test`.
