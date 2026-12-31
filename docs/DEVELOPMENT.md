# Flash Keep development guide

For anyone changing the code, person or AI agent. Read this first, then `AGENTS.md` (the architecture rules in short) and `roadmap.md` (what is done and what is still open). Companion files: [GUIDE.md](GUIDE.md) is the user guide and [DECISIONS.md](DECISIONS.md) records why things are the way they are.

## What the project is

- **The phone app** (`expo/`, Expo and React Native): backs up files and the whole photo library to drives plugged into the phone by cable (flash drives, SD cards in a reader, SSDs, hard drives). No backend, no account, no network. iOS and Android are one app from one codebase; platform differences stay inside `expo/lib/device.ts` and `expo/lib/words.ts`.
- **Flash Keep Decrypt** (`desktop/`, Electron with no other dependencies): a decrypt-only computer app that reads a drive and saves readable copies. It does no backup.

**Stage and terms:** the desktop app is beta and the phone apps are alpha. Version numbers say the stage: 0.0.x alpha, 0.1.x beta, 1.0 stable. The project is free under the GPL version 3 (`LICENSE`) and funded by donations only, through [GitHub Sponsors](https://github.com/sponsors/oakdalem). Bug reports and feature requests go to the [Discord](https://discord.gg/WUsvExr7zG); the code is at [github.com/oakdalem/FlashKeep](https://github.com/oakdalem/FlashKeep), with builds on its Releases page.

## Requirements the app must keep meeting

- Cable only. No RAID. Any number of drives, each holding its own full copy. The app opens no network connection and has no network code; a drive is whatever folder the system picker returns, and nothing checks how it is attached, so a network folder offered by the picker would be accepted. That case is untried, and nothing locks a drive's record against two phones writing at once.
- A backup goes to ONE drive per run. **Back up all plugged-in drives** is a row of ordinary runs, one drive after another in the order `backupQueue` gives (the chosen drive first), each with its own settings check and its own entry in the log; a drive that stops does not hold up the rest. **Stop** (`stopSync()` in `expo/lib/store.ts`) sets a flag that `syncToDrive` reads through its `stop` option before each file, so a run ends between two files with the record saved and `stopped` set on the result and the `Run`; in a round it also leaves the remaining drives alone. New data is added, changed data rewritten, unchanged data skipped.
- The screen is held on while a backup or **Restore many at once** runs, with no setting: a phone that locks itself suspends the app and stops the backup. `runSync()` in `expo/lib/store.ts` holds it through `keepScreenOn()` in `expo/lib/device.ts` (`expo-keep-awake`) and lets go however the run ends; **Back up all plugged-in drives** holds it under a second reason for the whole round, so it does not time out between two drives; `restoreMany()` in `expo/lib/device.ts` holds it from after the pickers until the last file, and so do `addFromDrive()` and `putBackFromTrash()` in `expo/lib/store.ts`. The power button still locks the phone.
- A file brought back off a drive (**Not on this phone**, **Put back**, **Keep** on Deleted elsewhere) is not kept inside the app. `homeFor()` in `expo/lib/sync.ts` decides where it goes: the photo library, the folder it was added from (`State.sources`), a folder the person chooses, or, only for a file with no folder on iPhone, the app. `planFor()` in `expo/lib/store.ts` asks for photo access and the folder once, before the drive is read or changed; `fetchIntoFolder()` in `expo/lib/device.ts` writes the file, never over an existing one, and returns it as a reference (`ref`). A file from a folder that has to be chosen again waits, so one folder's files are never split over two places.
- **Not on this phone** (`expo/app/incoming/[id].tsx`) lists files under their folders and lets some be chosen; a folder's row stands for everything beneath it. **Move to trash** calls `trashFromDrive()` in `expo/lib/store.ts`, which writes nothing to the drive: it dates the paths in `State.deleted`, exactly as deleting a file in the app does, so `onDriveOnly()` stops offering them and `syncToDrive()` dates them into each drive's trash at its next backup. Its undo removes only the dates it set.
- The recovery key can be copied and pasted on the **Drives** screen: `copyText()` and `pastedText()` in `expo/lib/device.ts` (`expo-clipboard`). The buttons are left out where the module is missing (`clipboardAvailable`).
- The person chooses how many older versions are kept per file, 0 to 10 (10 when not set; `keep` in the store, `keepOf` and `MAX_KEEP` in `sync.ts`), never more. A version beyond that number is deleted from the drive for good when the file next changes; it does not go to the trash.
- The app opens empty: no example files or drives, ever.
- Anything that reads a whole drive (adding a drive, Choose again, Recheck the drive) says so on screen while it runs (`reading` in the store, set to the drive's name and never saved).
- Encrypted by default, with a recovery key that can be written down and typed into another phone. Chosen files or folders can be left readable (a folder rule also covers files added later).
- The same photo is recognised as already backed up wherever it came from (restored from any drive, new library id, new name).
- A backup never writes over a file it finds on the drive: same data is skipped, different data is kept as an older copy. Every copy on a drive stays reachable from the app.
- Trash: a file deleted in the app, a photo deleted in the phone's photo app, or a file gone from an added folder (noticed by itself on Android, and when the folder is added again on iPhone) is marked as trash on the drive at the next backup (nothing is moved there). The Drives screen sets how long it stays, 30, 60 or 90 days (90 when not set), counted from the date recorded ON THE DRIVE, and whether it is then deleted for good by hand only (the default) or automatically at the next backup to that drive (`trashDays`, `trashAuto` in the store; `purgeAfterDays` in `syncToDrive`). By hand a file can also be deleted before its days are up (`early` in `purgeTrash` and `emptyTrash`, asked about on the Trash screen); a file that is not in the trash is refused either way, and both ways of deleting share `erase()` in `sync.ts`. Automatic deleting never takes a file this phone still holds, and **Empty the trash now** leaves those out too. Both settings are carried by the drive for the phones sharing it (see below); the date is the drive's.
- The Drives screen sets what a drive hides for encrypted files, any mix or none (`hide` in the store): file names, file sizes, dates. See "Hiding names, sizes and dates".
- Several phones, one drive: files a drive holds that this phone does not (`onDriveOnly`) are listed and can be added to the phone; trashed files are never offered. A file another phone deleted that this phone still holds (`deletedElsewhere`) is left untouched in the trash until the person chooses Keep or Remove on this phone (`untrash` option of `syncToDrive`, `kept` in the store). All phones need the same recovery key.
- Phones sharing a drive use the same settings, for any number of phones and drives. Each drive carries the settings that change what a backup does (`encrypt`, `plain`, `keep`, `trashDays`, `trashAuto`, the three `hide` switches) in `_flashkeep.settings.json`. When a drive is chosen, before every backup and after Recheck the drive (for the rechecked drive), and at no other time (`settleDriveSettings` in `lib/ask.ts`; changing a setting on the phone writes nothing to a drive): a setting that matches is left alone; one the drive holds differently, whichever side changed it, is put to the person, who takes the drive's values or keeps the phone's, and the result is saved on both. A new or replacement phone gets a lost phone's settings back this way. On an iPhone two drives with the same volume and folder names get the same address, so a drive counts as plugged in only when the `drive` name in its settings file is the one the phone saved for it (`mark` on the drive link, `isDrive` in `lib/drive-settings.ts`); choosing a drive the phone already knows by that name updates its row instead of adding one. The screens redraw their drive lights through `useDriveWatch` (`lib/drive-watch.ts`), which looks at the drives every few seconds, since nothing announces a pulled cable. Why it matters: `planFile` treats a different encrypted state as a change, so phones that disagree rewrite each other's copies; a lower `keep` prunes; a shorter automatic trash purges first.
- `also` on an entry lists other `hash` values for the same data (the same photo has a different library id on each phone). A different photo with the same name from another phone is stored beside it as `Photos/<name> (<id8>).<ext>`, never as a version.
- Deleting a photo asks where: from the app only, from the photo library only (backup stays), or both. Put back from the trash also returns the file to the phone.
- Bulk restore onto a new phone by kind of file and folder; photos and videos can go back into the photo library.
- "Remove here too" on the Deleted elsewhere screen asks, when any of the files is a photo or video, whether to keep it in the photo library or delete it there too (`lib/ask.ts`).
- In-app messages show their whole text, have an X to close them, and stay 30 seconds by default; the Drives screen has a Messages setting: 10, 20, 30 or 60 seconds, or until closed (`lib/toast-hold.ts`, `toastSeconds` in the store). Undo after removing files works for as long as its message is up: the phone copies are only deleted at the next delete, the next backup, or after 10 minutes.
- Times and dates are written the way the device is set: 12-hour with AM/PM or 24-hour, month or day first, with English words ("today", "Dec"). On the phone `timeStyle()` in `expo/lib/device.ts` reads the 12 or 24-hour switch and the region through `expo-localization` and hands them to `expo/lib/format.ts` at start and whenever the app comes back to the front; the desktop app formats with the computer's region (`app.getSystemLocale()`). This is display only: the dates in `_versions` file names never change form. Drives show a short nickname; the small print is the drive's own short id (`driveCode()` in `expo/lib/drive-settings.ts`, the last 8 characters of the `drive` name saved on it), never the folder name, which two drives can share. A drive at a known address counts as plugged in only when it carries that row's id (`isDrive()`), settings writes keep the id already on the drive, and `chooseDrive()` asks (`askSameId`) when a drive being added, or re-linked to a row without an id, carries another row's id. **Choose again** given a blank drive, or one with an id no row has, asks too (`relinkDoubt()` in `expo/lib/drive-settings.ts`, `askRelink`): **Add as a new drive** leaves the row alone and adds a row, **Replace** lets the row take the drive over, and backing out writes nothing to the drive.
- iOS and Android have the same capabilities and read and write the same drives.
- The desktop app only decrypts, never writes inside the drive's folder, never uses the network, and remembers the recovery key only when asked, in the operating system's key store.
- Encryption is standard, well known and current, never something home-made. See "Encryption, reviewed".
- The app can be built and installed without a paid developer account or an app store: an APK built from source on Android, Xcode with a free Apple Account on iOS.
- Documentation is part of the change: after anything major or important (new feature, changed rule, new screen or setting, renamed button, anything about how drives are written), update `README.md`, `docs/GUIDE.md`, `docs/DECISIONS.md` and this file in the same change.

## Where things live

| Path | Holds |
| --- | --- |
| `expo/lib/sync.ts` | Every backup rule and the on-drive layout. No phone APIs. Tested by `sync.test.ts`. |
| `expo/lib/seal.ts` | The layout of an encrypted file (`BKP2` read and written, `BKP1` read), padding, and what a file says about itself. No phone APIs and no cipher code: the platform's AES-256-GCM is handed in. Tested by `seal.test.ts`; `desktop/core.cjs` is its twin and `desktop/core.test.cjs` checks them against each other. |
| `expo/lib/device.ts` | Every phone capability: pickers, photo library, drive folders, encryption, secure key. `device.web.ts` is its Quick view twin. |
| `expo/lib/store.ts` | App state (files, drives, settings, the last 10 backups of each drive in `log` (`trimLog` in `sync.ts`; `clearHistory()` empties one drive's entries or all of them, and its undo merges them back with `mergeLog`), deleted records, plain rules), saved with AsyncStorage. `sync`, `lastRun` and `reading` are live state and are not saved. `recheckDrive` lists the drive once (`listAll`) and asks about a single file only when the listing does not show it, because asking a drive about each file in turn is slow on Android. |
| `expo/lib/drive-settings.ts` | The settings a drive carries for the phones sharing it: reading them, comparing them with the phone's, deciding what to ask. No phone APIs. Tested by `drive-settings.test.ts`. |
| `expo/lib/drive-watch.ts` | `useDriveWatch`: looks at the drives every few seconds and when the app comes back to the front, so the drive lights follow a pulled cable. |
| `expo/lib/browse.ts` | Folder listing, search, restore selection. Tested. |
| `expo/lib/format.ts`, `expo/lib/ask.ts` | Time and count wording (tested by `format.test.ts`); the prompts: delete from where, the drive's settings, whether a drive is one already known. |
| `expo/lib/links.ts` | The Discord, GitHub and Sponsors addresses, the stage shown in the app (`STAGE`) and `openLink`. Shown as three small text links at the bottom of the Drives screen. The desktop app keeps the same three addresses in `LINKS` in `main.cjs`; change both together. `.github/FUNDING.yml` names the Sponsors account for the repository's Sponsor button. |
| `expo/lib/words.ts` | Words that differ by platform ("Photos" on iPhone, "the gallery" on Android). Use it instead of writing either name into a screen. |
| `expo/build-apk.sh` | Builds and signs the Android APK on Linux or macOS. |
| `desktop/` | Flash Keep Decrypt. `core.cjs` (reading a drive, decrypting; plain Node, tested by `core.test.cjs`), `main.cjs` + `preload.cjs` + `index.html` + `renderer.js` (the Electron window), `cli.cjs` (same job in a terminal), `build.sh` (one `.exe`, one `.AppImage`, one `.app`). |
| `expo/lib/toast-hold.ts`, `expo/components/ui/Toast*.tsx` | How long in-app messages stay, and the message itself. |
| `expo/app/` | Screens: `index` (main list), `drives` (drives, the settings as rows that open in place, Recent backups as one closed row holding one closed fold per drive, each with **Clear history**, and **Clear all history** under them, and at the bottom the version, stage and three links), `drive/[id]`, `file/[id]`, `restore/[id]`, `trash/[id]`, `incoming/[id]` (on the drive but not on this phone), `deleted/[id]` (deleted on another phone, still held here). |
| `docs/screenshots/` | The README's pictures. `phones.png` and `computer.png` are the ones shown; `phone-*.png` and `desktop.png` are the plain screenshots they are made from. All data in them is made up. |

Checks, from `expo/`: `bun test`, `tsgo --noEmit`, `tsgo --noEmit -p tsconfig.web.json`, `bun run lint`. From `desktop/`: `node --test`.

## How to work on this app (procedures)

**Making any change**

1. Read this file, `AGENTS.md` and `roadmap.md`.
2. A backup rule (what is skipped, versioned, trashed, matched) goes in `expo/lib/sync.ts` with a test in `sync.test.ts`. Anything that touches the phone goes through `expo/lib/device.ts`, with a matching export in `device.web.ts`.
3. From `expo/`, run `bun test`, `tsgo --noEmit`, `tsgo --noEmit -p tsconfig.web.json` and `bun run lint`. All four should pass with nothing reported. From `desktop/`, run `node --test`.
4. Say plainly what was checked only by tests or in the browser preview and not on a real phone, and list it in `roadmap.md` until someone has tried it.
5. Update the documentation (see the last requirement above), then commit.

**Changing what is written on a drive**

1. Do not rename, remove or change the meaning of anything in "The on-drive format" below. Only add optional fields.
2. Make sure an app without the new field still reads the drive correctly, and add a test for a record that lacks it.
3. Describe the new field in the format section in the same change, and change `desktop/core.cjs` to match.

**Building the Android app (Linux or macOS)**

1. Tools: Git, Node.js, Bun, Java 17 or newer, and the Android command-line tools. With Homebrew: `brew install git node openjdk@17 oven-sh/bun/bun` and `brew install --cask android-commandlinetools`. Any other way of installing them works when `JAVA_HOME` and `ANDROID_HOME` are set. The script accepts the Android licences, and the build downloads the Android platform, build tools and NDK it needs (several GB the first time).
2. Run `./expo/build-apk.sh`. It runs `bun install`, `npx expo prebuild --platform android`, `./gradlew assembleRelease` for arm64 phones, signs the result and saves `~/FlashKeep.apk` (one file; the signing step is told not to write a `.idsig` file beside it). The first build takes 15 to 40 minutes.
3. Install: copy `~/FlashKeep.apk` to the phone and open it, or plug the phone in with USB debugging on and run `./expo/build-apk.sh install`.
4. The APK is signed with `~/.flashkeep/flashkeep.keystore`, made on the first run (password `flashkeep`; it only stops a different app being installed over this one). A build signed with another key will not install over the app, and uninstalling the app erases the encryption key and the few files held in the app's `vault/` folder (see Files stay where they are), so keep a copy of the keystore.
5. `expo/android/` is generated and not in git; delete it to start clean.

Minimum Android 7.0 (API 24), the default of the Expo version in use; nothing in `expo/app.json` raises it.

**Building the iOS app (macOS with Xcode)**

1. From `expo/`: `bun install`, then `npx expo run:ios --device --configuration Release`, and pick the real phone by its name.
2. First time, and whenever the generated `expo/ios/` folder is made again: in Xcode choose the team and a unique Bundle Identifier under Signing & Capabilities, and with a free Apple Account remove the Push Notifications capability. The steps are in [GUIDE.md](GUIDE.md).
3. With a free Apple Account as a Personal Team in Xcode the app runs for 7 days and is then rebuilt. Files, drives and the key survive a rebuild; deleting the app from the phone erases the key.

**Making a release**

1. Version numbers say the stage: 0.0.x alpha, 0.1.x beta, 1.0 stable. The phone app's number is `version` in `expo/app.json` and `expo/package.json`, and its stage word is `STAGE` in `expo/lib/links.ts` (both are shown at the bottom of the Drives screen); the desktop app's is `version` in `desktop/package.json`.
2. Raise `android.versionCode` in `expo/app.json` with every Android release; Android refuses a build whose code is lower than the one installed.
3. The two apps are released separately on the repository's Releases page, with tags `android-v<version>` and `desktop-v<version>`. Release files carry no stage word in their names.
4. `android.package` and `ios.bundleIdentifier` in `expo/app.json` are what a phone and a store know the app by. Once a build has been released they must never change: a build under another id installs as a different app, without the saved key.

**When a problem is reported from a phone**

1. Find the rule or screen involved and reproduce it with a test in `sync.test.ts` or `browse.test.ts` first where possible.
2. Never "fix" a drive problem by treating an unreadable drive or record as empty; see `AGENTS.md`.
3. Check the other paths that share the same assumption (single file, bulk, photos, second phone) before calling it fixed.

## The on-drive format (the contract between phones and the desktop app)

Anything that reads or writes a drive, on any platform, must match this exactly. Changing it breaks drives already in use, so only ever add optional fields.

- **Root**: the folder picked on the drive.
- **Files**: stored at their own path, folders kept (`Photos/IMG_1.HEIC`, `Vault/Documents/a.pdf`). An encrypted copy has `.flashkeep` added to the name; a readable one is the plain file.
- **Older copies**: `_versions/<file path as on disk>/<YYYY-MM-DD HH.MM.SS> <file name>`, in the phone's local time, 24-hour. The app parses these names to find copies its record lost (`adoptVersions`), so the stamp format must not change.
- **Record**: `_flashkeep.json` at the root, a JSON object of path (without the `.flashkeep` ending) to `Entry` (see `sync.ts`): `hash`, `size`, `syncedAt`, `versions[]` (`savedAt`, `hash`, `size`, `path`), and optional `sealed`, `path`, `missing`, `trashedAt`, `restoredAt`, `content`, `also`. Times are milliseconds since 1970.
  - `hash` is `<size>-<modification time>` for picked files (the md5 of the file in records written earlier, still recognised) and `<asset id>:<modification time>` for library photos. Neither means anything on another phone, so `content` (md5 of the readable data) is what proves two files are the same. For a picked file it is worked out only when the stamp changed and the size did not; then the same data is skipped and the old stamp is kept in `also`.
  - `trashedAt` is the trash. Nothing is moved on the drive. `restoredAt` stops another phone's queued deletion from trashing a file that was put back.
- **Encrypted file, `BKP2`**: the 4 bytes `BKP2`, 16 random bytes (the file's id), then pieces of `[4 bytes big-endian: top bit set on the last piece, low 31 bits the length][sealed piece]`. A sealed piece is AES-256-GCM in expo-crypto's "combined" form: 12-byte nonce, ciphertext, 16-byte tag. Piece 0 is a small JSON note about the file (`path`, `at` in milliseconds, `size` the real length). Pieces 1 to n are the data, up to 4 MB each; when sizes are hidden, zeros follow the data up to a rounded length (Padmé) and `size` says where the data ends. The last piece holds 8 bytes, big-endian: how many data bytes came before it, padding included. Every piece is sealed with additional authenticated data `"BKP2" | id | piece number (8 bytes big-endian) | last (1 byte, 0 or 1)`. A reader must fail when a piece does not open, when the file ends without the last piece, when anything follows the last piece, or when the count does not match. Code: `expo/lib/seal.ts` and `open()` in `desktop/core.cjs`.
- **Encrypted file, `BKP1`** (read only): the 4 bytes `BKP1`, then repeated pieces of `[4-byte big-endian length][sealed piece]` with no additional data, so nothing ties a piece to its place. The app never writes this form; every reader still opens it.
- **Hidden names**: with file names hidden, an encrypted copy is written to `_data/<first two characters of id>/<id>.flashkeep`, where the id is 32 random hex characters with no meaning. The record's `path` field says where each file is. Its older copies go to `_versions/_data/../<id>.flashkeep/<stamp> <id>.flashkeep`, or `/<another id>.flashkeep` with no stamp when dates are hidden too; such a copy's date is the `at` inside it.
- **Encrypted record**: `_flashkeep.sealed` at the root is the same JSON as `_flashkeep.json`, sealed as `BKP2`. When it exists it is the record and `_flashkeep.json` is ignored. It is written once any hide option is on, the readable record is then deleted, and a drive that has it keeps it even if the options are switched off later.
- **Settings**: `_flashkeep.settings.json` at the root, readable JSON, optional: `encrypt`, `trashAuto`, `hideNames`, `hideSizes`, `hideDates` (true or false), `keep` (0 to 10), `trashDays` (30, 60 or 90), `plain` (paths of files and folders left unencrypted), `drive` (a random name the drive is given the first time a phone chooses it; its last 8 characters are the short ID the app shows, and a phone keeps the name a drive already carries when it writes this file). Every field is optional; a reader ignores fields it does not know and treats a missing or invalid one as "not said", never as a conflict. It is never encrypted, so it can be read before a key is entered; it says nothing a look at the drive does not already show. It is not a backed-up file: listings and the desktop app skip it. Someone who can write to the drive can change it, which is why a phone never follows it without asking.
- **Key**: 32 random bytes, stored as 64 hex characters in the phone's secure storage under `flashkeep.key`. The recovery key is that hex in groups of four. File contents are always encrypted; names, sizes and dates are readable unless hidden.
- **On the phone, not the drive**: app state is saved under `flashkeep/v1`.

## Encryption, reviewed

The encryption must be standard and current, with no cipher code of the project's own. What the code does, read from the installed `expo-crypto` sources:

- **Cipher: AES-256-GCM**, the standard authenticated cipher (NIST SP 800-38D), done by the operating system's own library: Apple CryptoKit on iPhone, `javax.crypto` `AES/GCM/NoPadding` on Android, OpenSSL through `node:crypto` on desktop. No cipher code is written in this project.
- **Key:** 256 random bits from the system's key generator, kept in the iOS Keychain or Android Keystore. It is not derived from a password, so there is nothing to guess; the recovery key IS the key.
- **Nonce:** a fresh random 96-bit nonce for every 4 MB piece, from the system's secure random source. **Tag:** 128 bits. Both are the standard sizes.
- **What is home-made:** only the wrapping around the cipher, the layout that cuts a file into 4 MB pieces so a large video never sits in memory. It is simple, but it is this project's own, and it has known limits:
  1. In `BKP1` files, pieces are sealed one by one and not tied to their position or file, so someone who can write to the drive could cut a file short, drop or reorder pieces, or swap in a piece from another file unnoticed (they still could not read or forge anything). `BKP2`, the only form written, closes this: each piece is bound to its file and place through AES-GCM's own additional authenticated data, with a marked last piece, the same idea as the STREAM construction used by age and libsodium's secretstream. Not covered by either form: swapping two whole files, or putting an older whole copy back in place of a newer one.
  2. By default names, folder names, sizes and dates are not encrypted, and the record holds an MD5 of each photo's readable data (`content`), so someone holding the drive can see what is there by name and confirm whether a file they already have is on it. These can be hidden; see below. MD5 is used only to spot the same data, never for security.
  3. Size padding uses Padmé (Nikitin et al., PURBs, 2019), a published scheme: at most about 12% is added.
- Random nonces with one key are safe up to about 2^32 pieces (NIST's limit), which is 16 million terabytes at 4 MB a piece.

## Hiding names, sizes and dates

Three switches on the Drives screen, under Encryption, each on its own, all off by default (`hide` in the store, `Hide` in `sync.ts`). They only affect encrypted files; a file left unencrypted on purpose keeps its name and size. They apply to files written from then on: a file already on a drive is not renamed or rewritten until its data changes.

- **File names**: copies go under meaningless names in `_data/` (see the format). The real path is in the record and inside each copy, so a drive whose record is lost is rebuilt by asking each hidden copy what it is (`aboutOf` on the drive, `aboutsFor` and `adoptVersions` in `sync.ts`); only copies the record does not account for are opened, so a normal backup opens none.
- **File sizes**: each copy is padded inside the encryption to a rounded length. Up to about 12% more space.
- **Dates**: older copies of hidden-name files carry no date in their name. The dates of visible-name files stay in their older copies' names, and the drive's own file system still shows when each file was written to it; the app cannot change that.
- With any of the three on, the record is encrypted (`_flashkeep.sealed`), which is what really hides names, sizes, backup dates and trash dates of everything, since the readable record listed them all.
- Checked by tests (`sync.test.ts`, `seal.test.ts`, `desktop/core.test.cjs`).

## The desktop decrypt app (`desktop/`)

Flash Keep Decrypt reads a backup folder on a drive and saves readable copies somewhere else. It does no backup, never writes inside the drive's folder (saving there is refused) and refuses every network request. The recovery key is held in memory only, unless the person ticks **Remember**: then it is kept encrypted by the computer's own key store through Electron's `safeStorage` (macOS Keychain, Windows DPAPI, the Linux keyring) in the app's settings folder as `recovery-key.bin`, and **Forget** removes it. Where no real key store is available (Linux without a keyring, where Electron would fall back to a fixed password) saving is refused.

- It lists what is really on the drive by walking the folder, so it works when `_flashkeep.json` is damaged or gone; the record is only used to mark what is in the trash. Latest copies, older copies (`_versions`) and readable files are all listed; both encrypted forms (`BKP1`, `BKP2`) are read. Files under hidden names show their real names once the key is entered (from the encrypted record, or from the file itself); without the key they are listed as "Hidden name".
- The window (`renderer.js`) groups the listed files into their folders (`tree()`): a folder row carries the count and size of everything under it and a tick box that takes all of it, folders start closed unless the drive has only one at its top, and a search shows every folder with a match open. Files under hidden names sit together in one "Hidden names" folder until the key is entered. At most 400 files are drawn per folder; ticking the folder still takes all of them.
- Saving keeps the folders. An older copy is saved beside the latest as `<name> (older copy <date>)<ext>`. A file already in the output folder is never written over: the new one gets ` (2)`. A wrong key, a damaged file or a file cut short fails for that file only and leaves no half-written copy.
- **Open** decrypts one file into the computer's temporary folder and opens it; those copies are deleted when the app closes.
- The **Discord**, **GitHub** and **Sponsors** links at the top of the window ask the main process for one of three fixed names (`open-link`); it opens that address in the person's browser with `shell.openExternal`. The window can pass no address of its own, and the app's own network block is unchanged.
- For pictures and checks without a person: `--drive <folder>` opens that backup folder at start, and `FLASHKEEP_SHOT=<file.png>` saves a picture of the window and quits, and `FLASHKEEP_KEY=<recovery key>` supplies the key without typing it (the window and `cli.cjs` both read it).
- Run from source: `cd desktop && npx -y electron .` (add `--no-sandbox` when it refuses to start on Linux). Without a window, needing only Node.js: `node desktop/cli.cjs <backup folder> <output folder> [--older] [--no-trash]`.
- Build: `./desktop/build.sh` on Linux or macOS makes one download per system in `desktop/release/`; `./desktop/build.sh windows|linux|mac` makes one. It needs Node.js and curl, plus the tool named below for each, and skips a target whose tool is missing. Everything is assembled in a temporary folder; the two downloaded pieces are kept in `desktop/release/.cache/`.
  - `FlashKeepDecrypt.exe` (Windows x64, one file): the packaged app folder as a 7z archive, joined behind 7-Zip's own self-extracting module (`7zSD.sfx` from the LZMA SDK) and a short config naming the program to run. Opening it unpacks to a temporary folder, runs the app, and removes the folder when the app closes. `resedit-cli` gives the module the app's icon and name and a manifest with `asInvoker`, so Windows does not ask for administrator rights. Needs `7z`, `7zz` or `7za` (`brew install sevenzip`). The remembered key lives in the user's profile, not in the temporary folder, so it survives.
  - `FlashKeepDecrypt.AppImage` (Linux x64, one file): an AppDir (`AppRun`, a `.desktop` file, the icon, the packaged app under `app/`) squashed with `mksquashfs` (zstd) and joined behind the AppImage project's static `runtime-x86_64`. `AppRun` passes `--no-sandbox`, since Chromium's own sandbox cannot start from inside an AppImage on many systems and the app only ever loads its own files. Needs `mksquashfs` (`brew install squashfs`, or the `squashfs-tools` package). On a system without FUSE, run it with `--appimage-extract-and-run`.
  - `FlashKeepDecrypt.app` (macOS, Apple chips only): straight from `@electron/packager`.
  - All unsigned: Windows shows "unknown publisher" (More info, Run anyway), and antivirus tools are sometimes wary of self-extracting files; on macOS, if it says the app is damaged or will not open, run `xattr -cr FlashKeepDecrypt.app` and then `codesign --force --deep --sign - FlashKeepDecrypt.app` once (a build made on Linux carries no valid signature, which Apple-chip Macs insist on).
- Checked by `node --test` (listing, older copies, byte-for-byte decrypting, wrong key, damaged and cut files, refusing to write into the drive) and by opening files laid out by the phone's own code (`expo/lib/seal.ts` run on the computer), hidden names and encrypted record included; tampered ones are refused.

## Files stay where they are

The phone app keeps no copy of what it backs up. A `VaultFile` is read from one of three places (`localUri()` in `device.ts`):

- `assetId`: a photo or video in the phone's library.
- `ref`: a file left in a folder the person chose, or on Android a single picked file under the system's storage provider. `ref` is the file's address; `State.sources` maps each chosen folder's name to the folder's address.
- neither: the app's own `vault/` folder. Only for what has no other home: a single file the picker hands over as a copy (always on iPhone, where the picker opens with `asCopy`; on Android outside the system's storage provider, where the address carries no name), a chosen photo when the library can't be read, and a file brought onto the phone from a drive. Such a copy is moved in (`Picked.temp`), never copied twice.

Rules that follow:

- On Android the library is what sits under `DCIM`, `Pictures` or `Movies` (`inGallery()` in `sync.ts`, applied in `scanLibrary()`). Android's media index lists every picture and video on the phone, so without this a picture inside an added folder, or a file brought back into one, would be backed up a second time under `Photos/`.
- A library item is read through `source()`: `localUri` from `getAssetInfoAsync`, or on Android its `uri` when that is a `file://` address. Android fills `localUri` for pictures only; a video has just `uri`, and without the fallback every video counts as unreadable at each backup.

- Picking never reads file data. `describe()` takes size and modification time only. Reading a whole folder at pick time (the old md5) is what closed the app on a few gigabytes.
- md5 is worked out at backup time with `file.digest("MD5")` (`dataPrint()`), which runs off the JS thread.
- Adding shows that it is working: `pickFolder(found)` reports the number of files listed so far (every 100, when the screen gets its turn), and the first screen (`adding` in `app/index.tsx`) shows it in the bottom bar until the files are in the list. A second add is ignored until then.
- On iPhone a `ref` is readable only until the app closes; `foldersToChoose()` in `store.ts` lists the folders to choose again and the first screen asks for them. Unreadable files are skipped by a backup (`canRead`) and never count as deleted: only a folder that is chosen again and listed can report a file gone.
- Android keeps access to a chosen folder, so `refreshFolders()` in `store.ts` looks at every added folder again (`rereadFolder()` in `device.ts`) when the app opens and at the start of a backup: new and changed files join, and files gone from the folder leave the list and go to the trash on the drives. A folder that can't be read or lists as empty changes nothing. Its name goes into `State.unread` (never saved), which `foldersToChoose()` adds to the folders named on the first screen. `rejoining()` in `sync.ts` keeps out a file deleted in the app that is still in its folder; `State.vanished` marks the paths that left because the folder lost them, so those come back when the folder has them again. On iPhone none of this runs. Pulling the first screen down (`recheckPhone()` in `store.ts`) runs the same look on request, together with the photo library scan, on both phones; on iPhone only the photo library is looked at.
- A file held in `vault/` that is added again from its folder or the library becomes a `ref` or `assetId` file, and the `vault/` copy is deleted (`addPicked()` in `store.ts`).
- Deleting in the app removes a `vault/` copy (`forgetLocal()`); a `ref` file's original is never touched.
- Android keeps a limited number of saved picker addresses per app (512 on current versions). A folder uses one however many files it holds; each single picked file uses one. Drives use one each.

## How the iOS side works

The same file, `expo/lib/device.ts`, on the path where `SAF` is false.

- **Drive folders are ordinary paths**, picked with the system's folder picker, so files on a drive are read and written with expo-file-system directly.
- **Access is not kept.** iOS drops the app's access to a picked folder when the app restarts. The drive then shows as not reachable and the app offers **Choose the drive again**; it must never be read as an empty drive.
- **Two drives can share an address.** On iPhone, drives with the same volume and folder names get the same path; on Android the address is built from the volume's serial number, which two drives can share. `driveReachable()` in `expo/lib/device.ts` therefore reads the settings file on both platforms and counts a drive as plugged in only when it carries the expected name, which is why a drive is recognised by the `drive` name in its settings file and never by where it sits.
- **Photo library** is `expo-media-library/legacy`. A photo deleted through the app goes to the phone's Recently Deleted.
- **Renaming a drive** uses `Alert.prompt`. The encryption key is in the Keychain through `expo-secure-store`.
- `expo/ios/` is generated and not in git.

## How the Android side works

Everything Android-specific is in `expo/lib/device.ts`, switched by `SAF` (`Platform.OS === "android"`); `sync.ts`, `store.ts`, `browse.ts` and the screens are shared with iOS.

- **Drive folders are addresses, not paths.** The folder picker returns `content://com.android.externalstorage.documents/tree/<folder id>`. A file inside is `<that>/document/<encoded "folder id/relative path">` (`inside()`); a folder id ending in `:` is the top of a drive. Names are read back from those ids (`nameOf()`). The app only accepts folders from that provider (plugged-in drives and the phone's own storage appear under it) and throws `WrongPlace` for anything else, because other providers use ids that cannot be built from a path.
- **Why not expo-file-system's `copy`, `move` and `write` on a drive:** `new File(dir, "name")` joins paths and is wrong for these addresses; `copy`/`move` onto a drive file delete the destination and then fail to write it; a move between folders is not supported; and writing over an existing file does not shorten it on Android 10 and later, which would corrupt `_flashkeep.json`. So: a file is made with `Directory.createFile` (`blank()`), data is passed through open file handles in 4 MB pieces and the size compared (`pump()`), a move is copy, check, then delete, and the record is deleted and made afresh on every write. Reading a drive file into the app (`copy` to a local file) uses the normal call.
- **Access is kept.** Android remembers the app's permission for a chosen folder (`folderAccessKept`), so a drive is found again when plugged back in, as long as it shows up with the same id. "Choose again" is still offered. With known drives and none plugged in, the first screen (`app/index.tsx`) says it is looking for them; when one appears it becomes the drive in use and a message says it was found, and tapping a drive that is not plugged in leaves the plugged-in one in use.
- **Picked files** under the system's storage provider (`content://com.android.externalstorage.documents/`) carry their name in the address and are read in place (`ref`). From any other provider they arrive without their name, so each is copied into an empty folder under the cache (`picked/<n>/`), which brings the real name along, and that copy is moved into `vault/`.
- **Photo library** is `expo-media-library/legacy` as on iOS. `app.json` asks for images and video only and for `ACCESS_MEDIA_LOCATION`, without which Android strips the location out of photos as they are read. Deleting from the gallery is permanent on Android (no Recently Deleted); `lib/words.ts` says so in the prompts.
- **Renaming a drive** is typed on the drive's page (Android has no `Alert.prompt`).
- `android.allowBackup` is false so Android never uploads the app's data to a Google account. The encryption key is in the Android Keystore through `expo-secure-store`.
- Sharing drives with an iPhone: same on-drive format, same recovery key typed in on the Drives screen. Photo `hash` values differ per phone by design; `content` settles it. exFAT is the format both write; some Android phones cannot read exFAT or cannot write NTFS.
