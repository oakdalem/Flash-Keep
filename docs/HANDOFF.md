# Flash Keep handoff

Read this first, then `AGENTS.md` (architecture rules) and `roadmap.md` (what is done and what was never tried on a real phone). Two companion files: `docs/GUIDE.md` is the owner's guide (how to use everything, in his words) and `docs/HISTORY.md` is the dated record of decisions and turned-down ideas.

## What the app is

A personal phone app (Expo, under `expo/`) that backs up files and the whole photo library to plain USB drives plugged into the phone by cable. No backend, no account, no network. The owner uses two phones on the same set of drives.

**Platforms, since December 24, 2026: iPhone and Android, one app.** Both are built from the same code under `expo/`, and the owner asked that every important change or feature reach both. (From December 23 to 24 the owner had paused iOS work after moving to Android and Linux; that pause is over.) Android is the one the owner can try on a real phone, with an APK he builds on Linux; iOS changes are checked by tests and Quick view unless he builds on a Mac. Keep platform differences inside `expo/lib/device.ts` and `expo/lib/words.ts`.

**Name.** The app is called Flash Keep since December 24, 2026 (before that Baykeep). What changed: the app name, the store listing, the APK file (`~/FlashKeep.apk`), and the ending of NEW encrypted files, `.flashkeep`. Files ending in `.baykeep` are never renamed and are always still read. Everything else keeps the old word and must not be renamed: `_baykeep.json`, the secure-storage name `baykeep.key`, the saved-state name `baykeep/v1`, the package id in `app.json`, and the signing key `~/.baykeep/baykeep.keystore` with its `baykeep` alias and password. Renaming any of them cuts the app off from existing backups, the stored key, or installing over the existing app.

**Desktop.** `desktop/` holds Flash Keep Decrypt, a small computer app that only reads a drive and saves readable copies (no backup). See "The desktop decrypt app" below.

## What the owner requires

These came from the owner over the project and must keep holding:

- Cable only. No RAID. Any number of drives, each holding its own full copy.
- A backup goes to ONE drive per run. New data is added, changed data rewritten, unchanged data skipped.
- 10 older versions per file, never more.
- Encrypted by default, with a recovery key the owner can write down and type into another phone. Chosen files or folders can be left readable (a folder rule also covers files added later).
- The same photo is recognised as already backed up wherever it came from (restored from any drive, new library id, new name).
- A backup never writes over a file it finds on the drive: same data is skipped, different data is kept as an older copy. Every copy on a drive stays reachable from the app.
- Trash: a file deleted in the app, a photo deleted in the Photos app, or a file gone from a re-added folder is moved to the drive's trash at the next backup. The owner chooses on the Drives screen how long it stays, 30, 60 or 90 days (90 when not set), counted from the date recorded ON THE DRIVE, and whether it is then deleted for good by hand only (the default) or automatically at the next backup to that drive (`trashDays`, `trashAuto` in the store; `purgeAfterDays` in `syncToDrive`). Automatic deleting never takes a file this phone still holds. The setting is per phone; the date is the drive's.
- The owner chooses what a drive hides for encrypted files, any mix or none (`hide` in the store, Drives screen): file names, file sizes, dates. See "Hiding names, sizes and dates" below.
- The desktop app can remember the recovery key on the computer when the owner ticks that box, like the phone keeps it.
- Two phones, one drive: files a drive holds that this phone does not (`onDriveOnly`) are listed and can be added to the phone; trashed files are never offered. A file another phone deleted that this phone still holds (`deletedElsewhere`) is left untouched in the trash until the owner chooses Keep or Remove on this phone (`untrash` option of `syncToDrive`, `kept` in the store). Both phones need the same recovery key.
- `also` on an entry lists other `hash` values for the same data (the same photo has a different library id on each phone). A different photo with the same name from another phone is stored beside it as `Photos/<name> (<id8>).<ext>`, never as a version.
- Deleting a photo asks where: from the app only, from Photos only (backup stays), or both. Put back from the trash also returns the file to the phone.
- Bulk restore onto a new phone by kind of file and folder; photos and videos can go back into the Photos app.
- "Remove here too" on the Deleted elsewhere screen asks, when any of the files is a photo or video, whether to keep it in Photos or delete it from Photos too (`lib/ask.ts`).
- In-app messages show their whole text, have an X to close them, and stay 30 seconds by default. The Drives screen has a Messages setting: 10, 20, 30 or 60 seconds, or Stay until closed (`lib/toast-hold.ts`, `toastSeconds` in the store). Undo after removing files works for as long as its message is up: the phone copies are only deleted at the next delete, the next backup, or after 10 minutes.
- Keep `README.md`, `docs/GUIDE.md`, `docs/HISTORY.md` and this file current: after any major or important change (new feature, changed rule, new screen, new setting, renamed button, anything about how drives are written), update them in the same change: the guide when what the owner sees or does changes, the history with a dated line saying what was decided and why. The owner relies on GitHub and a local copy in case the Lovable account is lost.
- Times are US 12-hour with AM/PM, month first. Drives show a short nickname; the long folder id is small print.
- iPhone and Android must have the same capabilities and read and write the same drives (same recovery key, trash, older copies). Any important change or feature goes to both.
- A decrypt-only desktop app (no backup) for Linux as a Flatpak, Windows as a portable .exe and macOS as an .app, for reading a drive when no phone is at hand or the phone is lost.
- Encryption must be standard, well known and current, never something home-made. See "Encryption, reviewed" below.
- The owner builds the APK himself on Linux from GitHub with `expo/build-apk.sh`, and wants every command-line tool to come from Homebrew. No Play Store. (Earlier, on iPhone: no paid Apple Developer membership; built with Xcode and a free Apple Account, redone every 7 days. Never propose TestFlight or the App Store.)

## Where things live

| Path | Holds |
| --- | --- |
| `expo/lib/sync.ts` | Every backup rule and the on-drive layout. No phone APIs. Tested by `sync.test.ts`. |
| `expo/lib/seal.ts` | The layout of an encrypted file (`BKP1` read, `BKP2` read and written), padding, and what a file says about itself. No phone APIs and no cipher code: the platform's AES-256-GCM is handed in. Tested by `seal.test.ts`; `desktop/core.cjs` is its twin and `desktop/core.test.cjs` checks them against each other. |
| `expo/lib/device.ts` | Every phone capability: pickers, photo library, drive folders, encryption, secure key. `device.web.ts` is its Quick view twin. |
| `expo/lib/store.ts` | App state (files, drives, runs, deleted records, plain rules), saved with AsyncStorage. |
| `expo/lib/browse.ts` | Folder listing, search, restore selection. Tested. |
| `expo/lib/format.ts`, `expo/lib/ask.ts` | Time and count wording; the "delete from where" prompts. |
| `expo/lib/words.ts` | Words that differ by platform ("Photos" on iPhone, "the gallery" on Android). Use it instead of writing either name into a screen. |
| `expo/build-apk.sh` | Builds and signs the Android APK on Linux or macOS. |
| `desktop/` | Flash Keep Decrypt. `core.cjs` (reading a drive, decrypting; plain Node, tested by `core.test.cjs`), `main.cjs` + `preload.cjs` + `index.html` + `renderer.js` (the Electron window), `cli.cjs` (same job in a terminal), `build.sh`, `build-flatpak.sh`, `flatpak/`. |
| `expo/lib/toast-hold.ts`, `expo/components/ui/Toast*.tsx` | How long in-app messages stay, and the message itself. |
| `expo/app/` | Screens: `index` (main list), `drives`, `drive/[id]`, `file/[id]`, `restore/[id]`, `trash/[id]`, `incoming/[id]` (on the drive but not on this phone), `deleted/[id]` (deleted on another phone, still held here). |

Checks, from `expo/`: `bun test`, `tsgo --noEmit`, `tsgo --noEmit -p tsconfig.web.json`, `bun run lint`. From `desktop/`: `node --test`.

## How to work on this app (procedures)

**Making any change**

1. Read this file, `AGENTS.md` and `roadmap.md`.
2. A backup rule (what is skipped, versioned, trashed, matched) goes in `expo/lib/sync.ts` with a test in `sync.test.ts`, taken from the owner's own words. Anything that touches the phone goes through `expo/lib/device.ts`, with a matching export in `device.web.ts`.
3. From `expo/`, run `bun test`, `tsgo --noEmit`, `tsgo --noEmit -p tsconfig.web.json` and `bun run lint`. The web typecheck has known "implicitly has an 'any' type" errors in `lib/device.web.ts`; nothing else should fail.
4. Say plainly what was checked only by tests or in the browser preview and not on a real phone, and mark it in `roadmap.md`.
5. Update `README.md`, `docs/GUIDE.md`, `docs/HISTORY.md` and this file when the change is major or important, then commit.

**Changing what is written on a drive**

1. Do not rename, remove or change the meaning of anything in "The on-drive format" below. Only add optional fields.
2. Make sure an app without the new field still reads the drive correctly, and add a test for a record that lacks it.
3. Describe the new field in the format section below in the same change.

**Building and installing on Android (Linux)**

1. Once, install the tools with Homebrew: `brew install git node openjdk@17 oven-sh/bun/bun` and `brew install --cask android-commandlinetools`. Nothing else is needed: the script finds Java and the Android tools inside Homebrew, accepts the Android licences, and the build downloads the Android platform, build tools and NDK it needs by itself (several GB the first time).
2. Get the code: `git clone <repository url>` once, afterwards `git pull` inside the folder.
3. Run `./expo/build-apk.sh`. It runs `bun install`, `npx expo prebuild --platform android`, `./gradlew assembleRelease` for arm64 phones, signs the result and saves `~/FlashKeep.apk`. The first build takes 15 to 40 minutes.
4. Install: copy `~/FlashKeep.apk` to the phone and open it (allow installing from that app when asked), or plug the phone in with USB debugging on and run `./expo/build-apk.sh install`.
5. The APK is signed with `~/.baykeep/baykeep.keystore`, made on the first run (password `baykeep`; it only protects against installing a different app over this one). **Keep a copy of that file.** A build signed with another key will not install over the app, and uninstalling the app erases the encryption key and the app's own copies of files. There is no 7-day expiry on Android.
6. `expo/android/` is generated and not in git; delete it to start clean.

Requirements read from the installed packages on December 23, 2026: Gradle 9.4.1 (needs Java 17 or newer), compile SDK 37, build tools 37.0.0, NDK 27.1.12297006, minimum Android 8.0 (API 26). The script has not been run on a real Linux machine yet; `expo prebuild --platform android` was run and produced a valid project.

**Installing or refreshing the app on an iPhone (the owner now uses Android day to day)**

1. On the Mac, pull the latest code (GitHub Desktop: Fetch origin, then Pull origin).
2. In Terminal: `cd` into the `expo` folder, `bun install`, then `npx expo run:ios --device --configuration Release`, and pick the real phone by its name.
3. Signing uses a free Apple Account as a Personal Team in Xcode, so this is repeated every 7 days. Files, drives and the key survive a rebuild; deleting the app from the phone erases the key.

**When the owner reports a problem from the phone**

1. Find the rule or screen involved and reproduce it with a test in `sync.test.ts` or `browse.test.ts` first where possible.
2. Never "fix" a drive problem by treating an unreadable drive or record as empty; see `AGENTS.md`.
3. Check the other paths that share the same assumption (single file, bulk, photos, second phone) before calling it fixed.

## The on-drive format (the contract between phones)

Anything that reads or writes a drive, on any platform, must match this exactly. Changing it breaks drives already in use, so only ever add optional fields.

- **Root**: the folder the owner picked on the drive.
- **Files**: stored at their own path, folders kept (`Photos/IMG_1.HEIC`, `Vault/Documents/a.pdf`). An encrypted copy has `.flashkeep` added to the name (`.baykeep` when it was written before December 24, 2026); a readable one is the plain file. Readers must accept both endings; writers use `.flashkeep`. A file is never renamed from one ending to the other: an old file keeps `.baykeep` until its data changes, when it becomes an older copy (still `.baykeep`) and the new data is written as `.flashkeep`. A phone still running a build from before the change opens the latest copies fine (it follows `path` in the record) but does not recognise `.flashkeep` older copies or strays as encrypted, so update every phone before it writes to a shared drive again.
- **Older copies**: `_versions/<file path as on disk>/<YYYY-MM-DD HH.MM.SS> <file name>`, in the phone's local time, 24-hour. The app parses these names to find copies its record lost (`adoptVersions`), so the stamp format must not change.
- **Record**: `_baykeep.json` at the root, a JSON object of path (without the `.flashkeep` or `.baykeep` ending) to `Entry` (see `sync.ts`): `hash`, `size`, `syncedAt`, `versions[]` (`savedAt`, `hash`, `size`, `path`), and optional `sealed`, `path`, `missing`, `trashedAt`, `restoredAt`, `content`, `also`. Times are milliseconds since 1970.
  - `hash` is the md5 of the file for picked files, and `<asset id>:<modification time>` for library photos. A library id means nothing on another phone, so `content` (md5 of the readable data) is what proves two photos are the same.
  - `trashedAt` is the trash. Nothing is moved on the drive. `restoredAt` stops another phone's queued deletion from trashing a file that was put back.
- **Encrypted file, `BKP2`** (written since December 24, 2026): the 4 bytes `BKP2`, 16 random bytes (the file's id), then pieces of `[4 bytes big-endian: top bit set on the last piece, low 31 bits the length][sealed piece]`. A sealed piece is AES-256-GCM in expo-crypto's "combined" form: 12-byte nonce, ciphertext, 16-byte tag. Piece 0 is a small JSON note about the file (`path`, `at` in milliseconds, `size` the real length). Pieces 1 to n are the data, up to 4 MB each; when sizes are hidden, zeros follow the data up to a rounded length (Padmé) and `size` says where the data ends. The last piece holds 8 bytes, big-endian: how many data bytes came before it, padding included. Every piece is sealed with additional authenticated data `"BKP2" | id | piece number (8 bytes big-endian) | last (1 byte, 0 or 1)`. A reader must fail when a piece does not open, when the file ends without the last piece, when anything follows the last piece, or when the count does not match. Code: `expo/lib/seal.ts` and `open()` in `desktop/core.cjs`.
- **Encrypted file, `BKP1`** (read only; written before that date): the 4 bytes `BKP1`, then repeated pieces of `[4-byte big-endian length][sealed piece]` with no additional data. Nothing ties a piece to its place, so a file cut short or reordered opens without complaint. Never written any more, always read.
- **Hidden names**: with file names hidden, an encrypted copy is written to `_data/<first two characters of id>/<id>.flashkeep`, where the id is 32 random hex characters with no meaning. The record's `path` field says where each file is. Its older copies go to `_versions/_data/../<id>.flashkeep/<stamp> <id>.flashkeep`, or `/<another id>.flashkeep` with no stamp when dates are hidden too; such a copy's date is the `at` inside it.
- **Encrypted record**: `_baykeep.sealed` at the root is the same JSON as `_baykeep.json`, sealed as `BKP2`. When it exists it is the record and `_baykeep.json` is ignored. It is written once any hide option is on, the readable record is then deleted, and a drive that has it keeps it even if the options are switched off later.
- **Key**: 32 random bytes, stored as 64 hex characters in the phone's secure storage under `baykeep.key`. The recovery key is that hex in groups of four. File contents are always encrypted; names, sizes and dates are readable unless the owner hides them (see "Hiding names, sizes and dates").

## Encryption, reviewed (December 24, 2026)

The owner asked that the encryption be standard and current, not something an agent invented. What the code does, read from the installed `expo-crypto` sources:

- **Cipher: AES-256-GCM**, the standard authenticated cipher (NIST SP 800-38D), done by the operating system's own library: Apple CryptoKit on iPhone, `javax.crypto` `AES/GCM/NoPadding` on Android, OpenSSL through `node:crypto` on desktop. No cipher code is written in this project.
- **Key:** 256 random bits from the system's key generator, kept in the iOS Keychain or Android Keystore. It is not derived from a password, so there is nothing to guess; the recovery key IS the key.
- **Nonce:** a fresh random 96-bit nonce for every 4 MB piece, from the system's secure random source. **Tag:** 128 bits. Both are the standard sizes.
- **What is home-made:** only the wrapping around the cipher, the `BKP1` layout that cuts a file into 4 MB pieces so a large video never sits in memory. It is simple, but it is this project's own, and it has known limits:
  1. In `BKP1` files, pieces are sealed one by one and not tied to their position or file, so someone who can write to the drive could cut a file short, drop or reorder pieces, or swap in a piece from another file unnoticed (they still could not read or forge anything). **Fixed for every file written since December 24, 2026 by `BKP2`**: each piece is bound to its file and place through AES-GCM's own additional authenticated data, with a marked last piece, the same idea as the STREAM construction used by age and libsodium's secretstream. Existing `BKP1` files stay as they are until their data changes. Not covered by either form: swapping two whole files, or putting an older whole copy back in place of a newer one.
  2. By default names, folder names, sizes and dates are not encrypted, and the record holds an MD5 of each photo's readable data (`content`), so someone holding the drive can see what is there by name and confirm whether a file they already have is on it. The owner can now hide these; see below. MD5 is used only to spot the same data, never for security.
  3. Size padding uses Padmé (Nikitin et al., PURBs, 2019), a published scheme: at most about 12% is added.
- Random nonces with one key are safe up to about 2^32 pieces (NIST's limit), which is 16 million terabytes at 4 MB a piece.

## Hiding names, sizes and dates

Three switches on the Drives screen, under Encryption, each on its own, all off by default (`hide` in the store, `Hide` in `sync.ts`). They only affect encrypted files; a file left unencrypted on purpose keeps its name and size. They apply to files written from then on: a file already on a drive is not renamed or rewritten until its data changes.

- **File names**: copies go under meaningless names in `_data/` (see the format). The real path is in the record and inside each copy, so a drive whose record is lost is rebuilt by asking each hidden copy what it is (`aboutOf` on the drive, `aboutsFor` and `adoptVersions` in `sync.ts`); only copies the record does not account for are opened, so a normal backup opens none.
- **File sizes**: each copy is padded inside the encryption to a rounded length. Up to about 12% more space.
- **Dates**: older copies of hidden-name files carry no date in their name. The dates of visible-name files stay in their older copies' names, and the drive's own file system still shows when each file was written to it; the app cannot change that.
- With any of the three on, the record is encrypted (`_baykeep.sealed`), which is what really hides names, sizes, backup dates and trash dates of everything, since the readable record listed them all.
- **Every phone and the desktop app must be updated before a switch is turned on.** A build from before December 24, 2026 does not know `BKP2`, `_data/` or `_baykeep.sealed`: it would see the drive as empty or unreadable and could write a second, readable record beside the encrypted one.
- Checked by tests (`sync.test.ts`, `seal.test.ts`, `desktop/core.test.cjs`) and the switches in Quick view. Not tried on a phone.

## The desktop decrypt app (`desktop/`)

Flash Keep Decrypt reads a backup folder on a drive and saves readable copies somewhere else. It does no backup, never writes inside the drive's folder (saving there is refused) and refuses every network request. The recovery key is held in memory only, unless the owner ticks **Remember the key on this computer**: then it is kept encrypted by the computer's own key store through Electron's `safeStorage` (macOS Keychain, Windows DPAPI, the Linux keyring) in the app's settings folder as `recovery-key.bin`, and **Forget the key** removes it. Where no real key store is available (Linux without a keyring, where Electron would fall back to a fixed password) saving is refused.

- It lists what is really on the drive by walking the folder, so it works when `_baykeep.json` is damaged or gone; the record is only used to mark what is in the trash. Latest copies, older copies (`_versions`) and readable files are all listed; both endings and both encrypted forms (`BKP1`, `BKP2`) are read. Files under hidden names show their real names once the key is entered (from the encrypted record, or from the file itself); without the key they are listed as "Hidden name".
- Saving keeps the folders. An older copy is saved beside the latest as `<name> (older copy <date>)<ext>`. A file already in the output folder is never written over: the new one gets ` (2)`. A wrong key, a damaged file or a file cut short fails for that file only and leaves no half-written copy.
- **Open** decrypts one file into the computer's temporary folder and opens it; those copies are deleted when the app closes.
- Run from source: `cd desktop && npx -y electron .` (add `--no-sandbox` when it refuses to start on Linux). Without a window, needing only Node.js: `node desktop/cli.cjs <backup folder> <output folder> [--older] [--no-trash]`.
- Build: `./desktop/build.sh` (needs only Node.js) makes `desktop/release/FlashKeepDecrypt-win32-x64/` (portable folder with `FlashKeepDecrypt.exe`), `-darwin-arm64/` and `-darwin-x64/` (`FlashKeepDecrypt.app`), and `-linux-x64/` (start it with `flashkeep-decrypt.sh`). All unsigned: Windows shows "unknown publisher" (More info, Run anyway); on macOS, if it says the app is damaged or will not open, run `xattr -cr FlashKeepDecrypt.app` and then `codesign --force --deep --sign - FlashKeepDecrypt.app` once (a build made on Linux carries no valid signature, which Apple-chip Macs insist on).
- Flatpak: `./desktop/build-flatpak.sh` on Linux, with `flatpak` and `flatpak-builder` from the distribution (not in Homebrew) and the Flathub remote added. It installs the app and saves `desktop/release/FlashKeepDecrypt.flatpak`. The manifest is `desktop/flatpak/app.flashkeep.Decrypt.yml` (freedesktop runtime 25.08 with the Electron base app; no network permission).
- Checked on December 24, 2026: `node --test` (listing, both endings, older copies, byte-for-byte decrypting, wrong key, damaged and cut files, refusing to write into the drive), the command-line tool, and the window opened once on Linux with a made-up drive. Also checked: files laid out by the phone's own code (`expo/lib/seal.ts`, run on the computer with Node's AES-256-GCM in place of the phone's) open here, hidden names and encrypted record included, and tampered ones are refused. **Not checked: a file written by a real phone**, remembering the key (the build machine has no key store), the Windows and macOS builds actually running, and the Flatpak build, which was never run.

## How the Android side works

Everything Android-specific is in `expo/lib/device.ts`, switched by `SAF` (`Platform.OS === "android"`); `sync.ts`, `store.ts`, `browse.ts` and the screens are shared with iOS.

- **Drive folders are addresses, not paths.** The folder picker returns `content://com.android.externalstorage.documents/tree/<folder id>`. A file inside is `<that>/document/<encoded "folder id/relative path">` (`inside()`); a folder id ending in `:` is the top of a drive. Names are read back from those ids (`nameOf()`). The app only accepts folders from that provider (USB drives and the phone's own storage appear under it) and throws `WrongPlace` for anything else, because other providers use ids that cannot be built from a path.
- **Why not expo-file-system's `copy`, `move` and `write` on a drive:** `new File(dir, "name")` joins paths and is wrong for these addresses; `copy`/`move` onto a drive file delete the destination and then fail to write it; a move between folders is not supported; and writing over an existing file does not shorten it on Android 10 and later, which would corrupt `_baykeep.json`. So: a file is made with `Directory.createFile` (`blank()`), data is passed through open file handles in 4 MB pieces and the size compared (`pump()`), a move is copy, check, then delete, and the record is deleted and made afresh on every write. Reading a drive file into the app (`copy` to a local file) uses the normal call.
- **Access is kept.** Android remembers the app's permission for a chosen folder (`folderAccessKept`), so a drive is found again when plugged back in, as long as it shows up with the same id. "Choose again" is still offered.
- **Picked files** arrive without their name, so each is copied into an empty folder under the cache (`picked/<n>/`), which brings the real name along.
- **Photo library** is `expo-media-library/legacy` as on iOS. `app.json` asks for images and video only and for `ACCESS_MEDIA_LOCATION`, without which Android strips the location out of photos as they are read. Deleting from the gallery is permanent on Android (no Recently Deleted); `lib/words.ts` says so in the prompts.
- **Renaming a drive** is typed on the drive's page (Android has no `Alert.prompt`).
- `android.allowBackup` is false so Android never uploads the app's data to a Google account. The encryption key is in the Android Keystore through `expo-secure-store`.
- Sharing drives with an iPhone: same on-drive format below, same recovery key typed in on the Drives screen. Photo `hash` values differ per phone by design; `content` settles it. exFAT is the format both write; some Android phones cannot read exFAT or cannot write NTFS.

## Never tried on a real phone

**Android, as of December 23, 2026: checked on an Android emulator only, never on a real phone or a real USB drive.** On the emulator, with a folder of the phone's own storage standing in for the drive (same storage provider as a USB drive), these worked: choosing the folder, access kept after the app restarted, adding a picked file with its real name, adding a whole folder, an encrypted backup, a second backup that skipped the unchanged file, a file written into a new subfolder, saving a readable copy into another folder, delete then trash, put back from the trash, recheck, renaming the drive, and the message close button. Not tried anywhere on Android: a real USB drive (including choosing the top of the drive, exFAT, unplugging), a changed file becoming an older copy (the copy-then-delete move), the photo library (scan, backup, restore into the gallery, delete from the gallery), bulk restore, a drive written by the iPhone app, large files, and `expo/build-apk.sh` itself on Linux.

On iPhone, `roadmap.md` marks these. As of December 21, 2026: the two-phone screens (Not on this phone, Deleted elsewhere), the Photos question on "Remove here too", and the message setting were checked by tests and in Quick view only. Also: the phone viewer for drive copies, bulk restore, restore into Photos, the drive needing to be chosen again after a restart, trash, put back, deletions noticed in the Photos app, and adoption of copies the record lost were checked by tests and in Quick view only. The owner confirmed on an iPhone: backup, skip unchanged, older versions, full photo backup, a photo restore, and trash showing on the drive.
