# Roadmap

## Open
- [ ] Try an Android phone and an iPhone sharing one drive (same recovery key; the app should offer the drive's settings on the second phone)
- [ ] Long trial on both Android and iPhone before considering a public release; fix whatever is reported
- [ ] Before a public release: decide the app's public package id
- [ ] Publish the Android APK and the computer apps on the GitHub Releases page (tags `desktop-v…` and `android-v…`; no "alpha" in the APK file name)
- [ ] Not yet reported from real hardware: hiding sizes and dates; the reading and checking spinners and the one-pass recheck; expo/build-apk.sh on Linux; remembering the key in the macOS computer app (full list at the end of docs/DEVELOPMENT.md)

## Queued: one pass, waiting for the go-ahead (GitHub Sponsors approval)
- [ ] Version numbers: alpha is 0.0.1, beta will be 0.1.0, stable will be 1.0. Set the phone app to 0.0.1 (`expo/app.json`, `expo/package.json`) and make the docs match
- [ ] Repository address: `oakdalem/Flash-Keep` becomes `oakdalem/FlashKeep` in the phone app, the computer app and the docs
- [ ] Sponsors: third link to `https://github.com/sponsors/oakdalem` in both apps, `.github/FUNDING.yml`, README badge
- [ ] Phone app, Drives screen: About and help at the very bottom under the FLASH KEEP wordmark with three small text links (Discord, GitHub, Sponsors), no big buttons
- [ ] Phone app, Drives screen: Recent backups as its own row, closed by default, grouped by drive, compact rows
- [ ] Phone app: remove the leftover early-build example-file check in `expo/lib/store.ts`; rename the package from `lovable-app` to `flashkeep`
- [ ] Computer app: replace the two top-bar buttons with the same three quiet text links
- [ ] GitHub social preview image, 1280x640, icon colours, with a short line on what the app does
- [ ] README: centred icon, title, tagline and badges (Discord, GitHub Sponsors, Stars, Licence; no Issues or Forks); Status table just says the stage; drop "From version 1 on, ", the alpha warning sentence and the "Built with Lovable" line; three links at the bottom of Drives; supported drives (flash drives, SD cards, SSDs, hard drives, anything that holds files and folders; exFAT; hard drives may need their own power); note that outside contributions are not accepted for now
- [ ] docs/GUIDE.md: drop "from version 1 on", the testing-status wording, the early-build drive-ID backstory and the pre-release testing snapshot; three links; GrapheneOS note (Storage Scopes or folder backup; library scan and gallery restore need full photo access, untried there); supported drives
- [ ] docs/DEVELOPMENT.md: drop "from version 1", the date tags, "development builds before BKP2" and the pre-release testing history; three links
- [ ] docs/DECISIONS.md: remove the paid-store sentence, "from version 1", the whole "The name" section, the date tag, the early-build example backstory and the Flatpak / Intel Mac bullet; simplify Stages; "two help links" becomes three
- [ ] Rule for all docs: keep only what stays true for the current app; no pre-release history

## Done
- [x] GPL version 3 licence; free and donation-funded; Discord and GitHub links in the phone and computer apps; stages stated (computer app stable, phone apps alpha)
- [x] Phone app for iPhone and Android from one codebase: encrypted backup to one drive per run, unchanged data skipped, 0 to 10 older versions per file
- [x] Photos, folders and files; browse, search, open, restore one or many; select and remove
- [x] Trash on the drive for 30, 60 or 90 days, by hand or automatic; deletions in the photo app noticed
- [x] Several phones on one drive: Not on this phone, Deleted elsewhere
- [x] BKP2 encrypted form; optional hiding of names, sizes and dates; files left unencrypted on purpose
- [x] Drive record never wiped when a drive can't be read; Recheck the drive; copies the record lost are found again
- [x] Flash Keep Decrypt for computers: one .exe, one .AppImage, one .app for Apple chips, built by desktop/build.sh
- [x] Flash Keep name, icon and colours everywhere; public documentation in README.md and docs/
- [x] The app opens empty; Drives screen settings as rows that open in place; spinners while a drive is read or rechecked
- [x] Each drive carries the backup settings for every phone that shares it; a phone asks before taking a change, and a new phone is offered them when the drive is chosen (tests only)
- [x] Reported working on an iPhone: the settings question when a drive holds a different value; each drive showing its own short ID
- [x] Reported working on real hardware: iPhone with a real drive, Android phone with a USB drive (APK built on a Mac), the computer app on macOS, Linux and Windows
