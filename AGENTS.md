# Baykeep (phone app under `expo/`)

- Backup rules (skip unchanged, older versions, on-drive layout) live in `expo/lib/sync.ts` with no phone APIs, tested by `bun test` from `expo/`. Why: these rules must stay verifiable without a device.
- All phone capabilities (pickers, drive folders, encryption, secure key) go through `expo/lib/device.ts`, with `device.web.ts` as the Quick view twin. Why: new native modules must be loaded behind an availability check in one place.
- App state is the small external store in `expo/lib/store.ts`, saved with AsyncStorage; the encryption key lives only in secure storage. Why: no backend, everything stays on the phone.
