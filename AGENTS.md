# Baykeep (phone app under `expo/`)

- Backup rules (skip unchanged, older versions, on-drive layout) live in `expo/lib/sync.ts` with no phone APIs, tested by `bun test` from `expo/`. Why: these rules must stay verifiable without a device.
- All phone capabilities (pickers, drive folders, encryption, secure key) go through `expo/lib/device.ts`, with `device.web.ts` as the Quick view twin. Why: new native modules must be loaded behind an availability check in one place.
- App state is the small external store in `expo/lib/store.ts`, saved with AsyncStorage; the encryption key lives only in secure storage. Why: no backend, everything stays on the phone.
- A drive counts as reachable only when its folder can be listed, and an unreadable drive record throws instead of reading as empty. Why: iOS drops folder access when the app restarts, and treating that as an empty drive wipes the record of what is backed up.
- A drive's trash is a date on the file's entry in the drive's own record (`trashedAt`); nothing is moved on the drive, and the 90-day rule is checked in `expo/lib/sync.ts` against that date. Why: two phones share the drives, so the drive must hold the clock, and moving files on a flaky cable risks losing them.
- The on-drive format (file layout, `_versions` names, `_baykeep.json`, the `BKP1` encrypted form) is documented in `docs/HANDOFF.md` and may only gain optional fields; update that file when it changes. Why: drives already in use, and a second phone or platform, must keep reading each other's backups.
