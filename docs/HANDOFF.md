# Flash Keep handoff

Read this first, then `AGENTS.md` (architecture rules) and `roadmap.md` (what is done and what was never tried on a real phone).

## What the app is

A personal phone app (Expo, under `expo/`) that backs up files and the whole photo library to plain USB drives plugged into the phone by cable. No backend, no account, no network. The owner uses two phones on the same set of drives.

**Platform, since December 23, 2026: Android, built on Linux.** The owner moved from iPhone and Mac to Android and Linux and asked that no more work go into the iOS version. The iOS code paths stay in place and unchanged (one codebase, the drives are shared), but new work is done and checked for Android only. Do not spend effort on iOS unless the owner asks.

**Name.** The app is called Flash Keep since December 24, 2026 (before that Baykeep). Only what people see changed: the app name, the store listing, the APK file (`~/FlashKeep.apk`). Everything already written to drives and phones keeps the old word and must not be renamed: the `.baykeep` file ending, `_baykeep.json`, the secure-storage name `baykeep.key`, the saved-state name `baykeep/v1`, the package id in `app.json`, and the signing key `~/.baykeep/baykeep.keystore` with its `baykeep` alias and password. Renaming any of them cuts the app off from existing backups, the stored key, or installing over the existing app.

## What the owner requires

These came from the owner over the project and must keep holding:

- Cable only. No RAID. Any number of drives, each holding its own full copy.
- A backup goes to ONE drive per run. New data is added, changed data rewritten, unchanged data skipped.
- 10 older versions per file, never more.
- Encrypted by default, with a recovery key the owner can write down and type into another phone. Chosen files or folders can be left readable (a folder rule also covers files added later).
- The same photo is recognised as already backed up wherever it came from (restored from any drive, new library id, new name).
- A backup never writes over a file it finds on the drive: same data is skipped, different data is kept as an older copy. Every copy on a drive stays reachable from the app.
- Trash: a file deleted in the app, a photo deleted in the Photos app, or a file gone from a re-added folder is moved to the drive's trash at the next backup. It can be deleted for good only by hand and only 90 days after the date recorded ON THE DRIVE.
- Two phones, one drive: files a drive holds that this phone does not (`onDriveOnly`) are listed and can be added to the phone; trashed files are never offered. A file another phone deleted that this phone still holds (`deletedElsewhere`) is left untouched in the trash until the owner chooses Keep or Remove on this phone (`untrash` option of `syncToDrive`, `kept` in the store). Both phones need the same recovery key.
- `also` on an entry lists other `hash` values for the same data (the same photo has a different library id on each phone). A different photo with the same name from another phone is stored beside it as `Photos/<name> (<id8>).<ext>`, never as a version.
- Deleting a photo asks where: from the app only, from Photos only (backup stays), or both. Put back from the trash also returns the file to the phone.
- Bulk restore onto a new phone by kind of file and folder; photos and videos can go back into the Photos app.
- "Remove here too" on the Deleted elsewhere screen asks, when any of the files is a photo or video, whether to keep it in Photos or delete it from Photos too (`lib/ask.ts`).
- In-app messages show their whole text, have an X to close them, and stay 30 seconds by default. The Drives screen has a Messages setting: 10, 20, 30 or 60 seconds, or Stay until closed (`lib/toast-hold.ts`, `toastSeconds` in the store). Undo after removing files works for as long as its message is up: the phone copies are only deleted at the next delete, the next backup, or after 10 minutes.
- Keep `README.md` and this file current: after any major or important change (new feature, changed rule, new screen, new setting, anything about how drives are written), update both in the same change. The owner relies on GitHub and a local copy in case the Lovable account is lost.
- Times are US 12-hour with AM/PM, month first. Drives show a short nickname; the long folder id is small print.
- Android must have every capability the iOS version has, and read and write the same drives (same recovery key, trash, older copies).
- The owner builds the APK himself on Linux from GitHub with `expo/build-apk.sh`, and wants every command-line tool to come from Homebrew. No Play Store. (Earlier, on iPhone: no paid Apple Developer membership; built with Xcode and a free Apple Account, redone every 7 days. Never propose TestFlight or the App Store.)

## Where things live

| Path | Holds |
| --- | --- |
| `expo/lib/sync.ts` | Every backup rule and the on-drive layout. No phone APIs. Tested by `sync.test.ts`. |
| `expo/lib/device.ts` | Every phone capability: pickers, photo library, drive folders, encryption, secure key. `device.web.ts` is its Quick view twin. |
| `expo/lib/store.ts` | App state (files, drives, runs, deleted records, plain rules), saved with AsyncStorage. |
| `expo/lib/browse.ts` | Folder listing, search, restore selection. Tested. |
| `expo/lib/format.ts`, `expo/lib/ask.ts` | Time and count wording; the "delete from where" prompts. |
| `expo/lib/words.ts` | Words that differ by platform ("Photos" on iPhone, "the gallery" on Android). Use it instead of writing either name into a screen. |
| `expo/build-apk.sh` | Builds and signs the Android APK on Linux or macOS. |
| `expo/lib/toast-hold.ts`, `expo/components/ui/Toast*.tsx` | How long in-app messages stay, and the message itself. |
| `expo/app/` | Screens: `index` (main list), `drives`, `drive/[id]`, `file/[id]`, `restore/[id]`, `trash/[id]`, `incoming/[id]` (on the drive but not on this phone), `deleted/[id]` (deleted on another phone, still held here). |

Checks, from `expo/`: `bun test`, `tsgo --noEmit`, `tsgo --noEmit -p tsconfig.web.json`, `bun run lint`.

## How to work on this app (procedures)

**Making any change**

1. Read this file, `AGENTS.md` and `roadmap.md`.
2. A backup rule (what is skipped, versioned, trashed, matched) goes in `expo/lib/sync.ts` with a test in `sync.test.ts`, taken from the owner's own words. Anything that touches the phone goes through `expo/lib/device.ts`, with a matching export in `device.web.ts`.
3. From `expo/`, run `bun test`, `tsgo --noEmit`, `tsgo --noEmit -p tsconfig.web.json` and `bun run lint`. The web typecheck has known "implicitly has an 'any' type" errors in `lib/device.web.ts`; nothing else should fail.
4. Say plainly what was checked only by tests or in the browser preview and not on a real phone, and mark it in `roadmap.md`.
5. Update `README.md` and this file when the change is major or important, then commit.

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

**Installing or refreshing the app on an iPhone (no longer the owner's platform)**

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
- **Files**: stored at their own path, folders kept (`Photos/IMG_1.HEIC`, `Vault/Documents/a.pdf`). An encrypted copy has `.baykeep` added to the name; a readable one is the plain file.
- **Older copies**: `_versions/<file path as on disk>/<YYYY-MM-DD HH.MM.SS> <file name>`, in the phone's local time, 24-hour. The app parses these names to find copies its record lost (`adoptVersions`), so the stamp format must not change.
- **Record**: `_baykeep.json` at the root, a JSON object of path (without `.baykeep`) to `Entry` (see `sync.ts`): `hash`, `size`, `syncedAt`, `versions[]` (`savedAt`, `hash`, `size`, `path`), and optional `sealed`, `path`, `missing`, `trashedAt`, `restoredAt`, `content`, `also`. Times are milliseconds since 1970.
  - `hash` is the md5 of the file for picked files, and `<asset id>:<modification time>` for library photos. A library id means nothing on another phone, so `content` (md5 of the readable data) is what proves two photos are the same.
  - `trashedAt` is the trash. Nothing is moved on the drive. `restoredAt` stops another phone's queued deletion from trashing a file that was put back.
- **Encrypted file**: the 4 bytes `BKP1`, then repeated pieces of `[4-byte big-endian length][sealed piece]`. Each piece is up to 4 MB of data sealed with AES-256-GCM in expo-crypto's "combined" form (nonce, ciphertext, tag). Check the nonce and tag sizes against the installed `expo-crypto` before writing any other reader.
- **Key**: 32 random bytes, stored as 64 hex characters in the phone's secure storage under `baykeep.key`. The recovery key is that hex in groups of four. Only file contents are encrypted; names, sizes and dates are readable.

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
