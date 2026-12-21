# Baykeep handoff

Read this first, then `AGENTS.md` (architecture rules) and `roadmap.md` (what is done and what was never tried on a real phone).

## What the app is

A personal iPhone app (Expo, under `expo/`) that backs up files and the whole photo library to plain USB drives plugged into the phone by cable. No backend, no account, no network. The owner uses two phones on the same set of drives.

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
- The owner will not pay for an Apple Developer membership. The app is installed from GitHub with Xcode and a free Apple Account (`npx expo run:ios --device --configuration Release` from `expo/`, redone every 7 days). Never propose TestFlight or the App Store.

## Where things live

| Path | Holds |
| --- | --- |
| `expo/lib/sync.ts` | Every backup rule and the on-drive layout. No phone APIs. Tested by `sync.test.ts`. |
| `expo/lib/device.ts` | Every phone capability: pickers, photo library, drive folders, encryption, secure key. `device.web.ts` is its Quick view twin. |
| `expo/lib/store.ts` | App state (files, drives, runs, deleted records, plain rules), saved with AsyncStorage. |
| `expo/lib/browse.ts` | Folder listing, search, restore selection. Tested. |
| `expo/lib/format.ts`, `expo/lib/ask.ts` | Time and count wording; the "delete from where" prompts. |
| `expo/lib/toast-hold.ts`, `expo/components/ui/Toast*.tsx` | How long in-app messages stay, and the message itself. |
| `expo/app/` | Screens: `index` (main list), `drives`, `drive/[id]`, `file/[id]`, `restore/[id]`, `trash/[id]`, `incoming/[id]` (on the drive but not on this phone), `deleted/[id]` (deleted on another phone, still held here). |

Checks, from `expo/`: `bun test`, `tsgo --noEmit`, `tsgo --noEmit -p tsconfig.web.json`, `bun run lint`.

## How to work on this app (procedures)

**Making any change**

1. Read this file, `AGENTS.md` and `roadmap.md`.
2. A backup rule (what is skipped, versioned, trashed, matched) goes in `expo/lib/sync.ts` with a test in `sync.test.ts`, taken from the owner's own words. Anything that touches the phone goes through `expo/lib/device.ts`, with a matching export in `device.web.ts`.
3. From `expo/`, run `bun test`, `tsgo --noEmit`, `tsgo --noEmit -p tsconfig.web.json` and `bun run lint`. The web typecheck has known "implicitly has an 'any' type" errors in `lib/device.web.ts`; nothing else should fail.
4. Say plainly what was checked only by tests or in the browser preview and not on a real iPhone, and mark it in `roadmap.md`.
5. Update `README.md` and this file when the change is major or important, then commit.

**Changing what is written on a drive**

1. Do not rename, remove or change the meaning of anything in "The on-drive format" below. Only add optional fields.
2. Make sure an app without the new field still reads the drive correctly, and add a test for a record that lacks it.
3. Describe the new field in the format section below in the same change.

**Installing or refreshing the app on the owner's iPhone**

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

## The planned Android version

The owner wants an Android app that works with the same drives as the iPhone app. Not started. Notes for whoever builds it:

- The project is already Expo, and `sync.ts`, `store.ts`, `browse.ts` and the screens are platform-neutral. The work is in `device.ts`: add Android behaviour there (or a `device.android.ts`), keeping the same exports.
- Drive access on Android goes through the Storage Access Framework, with `content://` folder addresses rather than file paths. Check that listing, moving, md5 and byte-range reads all work on those before relying on them; permission to a picked folder can be kept across restarts on Android, unlike iOS.
- Sharing a drive between phones needs the same recovery key typed into each (Drives screen, "Enter a key from another phone").
- Photo `hash` values differ per phone by design; the `content` fingerprint handles it. Photo paths are `Photos/<file name>`, and names can differ between platforms, which the "same photo under another name" rule in `syncToDrive` covers.
- Version stamps use local time; two phones in different time zones still sort correctly by `savedAt` in the record.
- exFAT is the drive format both platforms write; avoid characters in names that exFAT rejects.

## Never tried on a real phone

`roadmap.md` marks these. As of this note (December 21, 2026): the two-phone screens (Not on this phone, Deleted elsewhere), the Photos question on "Remove here too", and the message setting were checked by tests and in Quick view only. Also: the phone viewer for drive copies, bulk restore, restore into Photos, the drive needing to be chosen again after a restart, trash, put back, deletions noticed in the Photos app, and adoption of copies the record lost were checked by tests and in Quick view only. The owner confirmed on an iPhone: backup, skip unchanged, older versions, full photo backup, a photo restore, and trash showing on the drive.
