# Roadmap

## Open
- [ ] Not yet reported from an iPhone: each drive has its own short ID; a drive without an ID no longer passes for another at the same address; two drives that ended up with one ID are separated by Choose again and "No, a different drive" (tests only)
- [ ] Reported on iPhone: after choosing a drive from the main screen it showed every file as waiting. Likely the files went to the other drive during the mix-up; waiting to hear whether the drive really holds them
- [ ] Try an Android phone and an iPhone sharing one drive (same recovery key; the app should offer the drive's settings on the second phone)
- [ ] Long trial on both Android and iPhone before considering a public release; fix whatever is reported
- [ ] Before a public release: choose a licence and add a LICENSE file; decide the app's public package id
- [ ] Not yet reported from real hardware: hiding sizes and dates; the reading and checking spinners and the one-pass recheck; expo/build-apk.sh on Linux; remembering the key in the macOS computer app (full list at the end of docs/DEVELOPMENT.md)

## Done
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
- [x] Reported working on an iPhone: the settings question when a drive holds a different value
- [x] Reported working on real hardware: iPhone with a real drive, Android phone with a USB drive (APK built on a Mac), the computer app on macOS, Linux and Windows
