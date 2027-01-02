# Roadmap

## Open
- [ ] Try on a real iPhone and Android phone: **Add → A folder** with several gigabytes (should list quickly, take no extra space on the phone, and back up); close the app, open it, and use **Choose the folder again**; add a folder that was added before this change and check the first backup skips its files
- [ ] Try **Back up all plugged-in drives** with two or more real drives on a powered hub (tests and Quick view only so far)
- [ ] Have someone try a network folder (a share the phone's own file picker shows) as a drive: adding it, a backup, a dropped connection mid-backup, Recheck the drive (never tried; the app is made for cable drives)
- [ ] Try an Android phone and an iPhone sharing one drive (same recovery key; the app should offer the drive's settings on the second phone)
- [ ] Long trial on both Android and iPhone before promoting the app; fix whatever is reported
- [ ] Before a public release: decide the app's public package id (it cannot change afterwards without breaking updates)
- [ ] Publish the Android APK and the computer apps on the GitHub Releases page (tags `desktop-v…` and `android-v…`; no "alpha" in the APK file name)
- [ ] After the trial, once the package id is fixed and the first release is tagged: submit to IzzyOnDroid, then F-Droid (both free; nothing in the app's dependencies stands in the way)
- [ ] Upload the social preview image in the repository's settings (GitHub → Settings → General → Social preview)
- [ ] Later, for anyone who wants to take it on: bring back automatic checking of added folders on Android (removed because a folder chosen earlier was never read again on a pull, with no reason shown; reported on GrapheneOS). First step: show the exact reason the phone gives when a saved folder can't be reopened, then test on stock Android and on GrapheneOS. Until then, adding the folder again picks up its changes and skips what is unchanged
- [ ] Not yet tried on real hardware:
  - on a real Android phone and iPhone: the drive's list read back after each save and the two spare copies (only one replaced per session; a drive pulled without ejecting should come back with its list read from the other spare); rebuilding a list with an empty or cut-short file in `_data` (left out and counted, no wrong-key message)
  - the Android APK built without the network permission: the app's details list no network access, and adding photos, thumbnails, a backup, a restore and the three links still work
  - Stop during a backup and during Back up all plugged-in drives; on Android, the notice while the app looks for a known drive, the "found" message when one is plugged in, and a second drive at another drive's address not being taken for it
  - the three links at the bottom of the Drives screen and at the top of the packaged computer app; Recent backups grouped by drive, with Clear history, Clear all history and their Undo
  - hiding sizes and dates
  - the screen staying on during a backup, during Back up all plugged-in drives, during Restore many at once and during every other drive step or folder and photo read (adding a folder or All photos with a lot of files, Recheck the drive, emptying a full trash), and going back to its normal timeout afterwards, on an iPhone and an Android phone
  - times and dates following the device: an iPhone and an Android phone switched to a 24-hour clock and to a day-first region, and the computer app on a computer set that way
  - the reading and checking spinners, the one-pass recheck, and the settings question after Recheck the drive
  - `expo/build-apk.sh` on Linux; remembering the key in the macOS computer app
  - by tests and Quick view only, on either platform: Not on this phone, Deleted elsewhere, the photo-library question on "Remove here too", the message setting, bulk restore, deletions noticed in the photo app, adoption of copies the record lost
  - on Android, emulator only: backup, skipping, saving a readable copy, trash and put back, renaming a drive; not at all: a changed file becoming an older copy, the photo library, bulk restore, large files
  - on a real iPhone and Android phone: Not on this phone and Put back writing into a chosen folder or the gallery (asks for the folder and photo access, screen stays on, nothing kept in the app, an existing file is not replaced)
  - a file moved to another folder and a renamed file, on a real drive: the backup copies nothing, the file shows in its new folder, and restoring puts it there; the Trash screen's folders, with Put back and the bin on a folder
  - on a real iPhone and Android phone: **Add → All photos** pressed again picking up new, changed and deleted photos, its Leave out / Bring back question for photos removed in the app, and no look at the photos when the app opens or a backup starts; Recheck the drive saying why it couldn't finish (reported once as "couldn't be read" with the drive showing as plugged in)
  - on a real iPhone and Android phone: **Add → Photos** and **Files** with many items or a long video: the screen stays on from the picker until they are listed, and goes back to its timeout after backing out
  - on a real iPhone and Android phone: the spinner after choosing single photos, videos or files, while a copy is saved or opened on a file's page, and the spinner and bar while adding from Not on this phone
  - on GrapheneOS: All photos and putting photos back into the gallery (Storage Scopes)

## Done
- [x] GPL version 3 licence; free and donation-funded; Discord, GitHub and Sponsors as three small text links in the phone and computer apps; `.github/FUNDING.yml`
- [x] Versions: phone apps 0.0.1 (alpha), computer app 0.1.0 (beta); 1.0 will be stable
- [x] Drives screen: Recent backups is one closed row, grouped by drive; version, stage and links sit under the FLASH KEEP name at the bottom
- [x] Docs keep only what stays true for the current app: no pre-release history, dates or testing snapshots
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
