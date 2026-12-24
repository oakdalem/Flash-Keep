# Flash Keep history and decisions

What was asked for, what was decided and why, newest last. Dates are from the commit log. For the rules as they stand today read [HANDOFF.md](HANDOFF.md); for how to use the app read [GUIDE.md](GUIDE.md).

## December 18, 2026: first version (as "Baykeep")

- Asked for: an iPhone app for a 3-drive enclosure, with RAID, 10 older versions, skipping unchanged data, over cable or network.
- Decided: **cable only**, **no RAID** (an iPhone app cannot set one up, and the owner did not need it): each drive holds its own full copy, any number of drives. **Encryption added** (AES-256-GCM, key in the phone's secure storage, a recovery key to write down).
- Decided: **no paid Apple membership.** Built from GitHub with Xcode and a free Apple Account, rebuilt every 7 days. No IPA, no TestFlight, no App Store.

## December 19, 2026: the main features

- One drive per backup; the whole photo library; folders; typing a recovery key in on another phone.
- First run on the owner's iPhone with a real drive: backup, skip, older copies and a full photo backup worked.
- Opening files and older copies inside the app; folders and search on the first screen.
- Bulk restore by kind of file and folder; restoring photos into the photo library.
- Removing many files at once; a visible **Select** with **Select all**.
- **Recheck the drive**, for files deleted by hand on a drive.
- **A real bug, fixed:** after the app restarted, iPhone had dropped access to the drive's folder; the app read that as an empty drive, wiped its record and tried to back everything up again. Now a drive counts as reachable only when its folder can be listed, an unreadable record is an error and never "empty", and the app asks to choose the drive again.
- Leaving chosen files or folders unencrypted.
- **Trash:** deleted files go to a trash on the drive for 90 days. The date is written on the drive because two phones share the drives; nothing is moved on the drive because a flaky cable could lose a file mid-move.
- Deleting a photo asks where: the app only, Photos only, or both.
- **A real bug, fixed:** photos restored from one drive were backed up again to another as duplicates, because a restored photo gets a new id from the phone. Photos are now recognised by their data.
- Older copies and encrypted files that a drive's record had lost are found on the drive and listed again, so every copy stays reachable from the app.
- A backup never writes over a file it finds on the drive that the record does not know: same data is adopted, different data is kept as an older copy. (Asked about because of an unencrypted KeePass database.)
- **Put back** from the trash also returns the file to the phone.
- Times in US 12-hour AM/PM; drives get a short nickname with the long id in small print; recent backups show which drive.
- Photos deleted in the phone's photo app, and files gone from a re-added folder, go to the drive's trash at the next backup. Reason: backups happen about every two weeks and the owner will not hunt down deleted files drive by drive.

## December 21, 2026: two phones, messages, documentation

- Two phones on one drive: files from the other phone are listed (**Not on this phone**) and can be added; files it deleted wait on **Deleted elsewhere**. The owner chose **ask me each time** over keeping or removing automatically.
- **Remove here too** asks whether to delete the photo from the photo library as well. The owner uses the app as an offline sync and backup tool in one.
- In-app messages show their whole text, can be closed, and stay 30 seconds unless changed (10, 20, 30, 60 seconds, or until closed).
- `docs/HANDOFF.md` written so another person or AI agent can pick the project up. Standing rule from the owner: **after any major or important change, update the README and the docs in the same change**; GitHub and a local copy are the safety net if the Lovable account is lost.

## December 23, 2026: Android

- The owner moved to Android and Linux. Android version built with everything the iPhone app has, from the same code.
- Android reaches a drive through folder "addresses", not paths, and several ordinary file calls corrupt or delete files there; all of that is handled in one file (`expo/lib/device.ts`).
- `expo/build-apk.sh` builds and signs the APK on Linux with tools from Homebrew, as asked. The signing key is `~/.baykeep/baykeep.keystore` on the computer.
- Checked on an Android emulator only.

## December 24, 2026: Flash Keep, the computer app, stronger encryption

- **Renamed to Flash Keep.** A web search found nothing with that exact name (closest: FlashKeepers, a flashcards app; flashkeep.com, a taken domain; Flashkeeper, chip hardware; Flash Keeper, an old Windows program; KeepFlash, a notes service). **Trademark registers were not searched**; do that before publishing.
- New encrypted files end in `.flashkeep`; `.baykeep` files are still read and never renamed. `_baykeep.json`, the storage names, the package id and the keystore keep the old word, because renaming them would cut the app off from existing backups, the saved key and installed builds.
- **iPhone and Android are one app again:** since they share the code, every important change goes to both.
- **Flash Keep Decrypt** (`desktop/`): a decrypt-only computer app for Linux (Flatpak), Windows (portable) and macOS, for when no phone is at hand. It never writes to the drive and never goes online.
- **Encryption reviewed** at the owner's request that it be standard and current: AES-256-GCM from the operating system's own libraries, nothing home-made in the cipher. Two limits found in the wrapping around it, both then addressed:
  - Pieces of a file were not tied to their place, so a file could be cut short or reordered unnoticed. Fixed by a new form, `BKP2`, for every file written from now on; older `BKP1` files are still read.
  - Names, sizes and dates were readable on the drive. Now optional to hide, each on its own switch.
- Trash length became a choice: 30, 60 or 90 days, deleted by hand or automatically.
- The computer app can remember the recovery key in the computer's own key store, when asked.
- `docs/GUIDE.md` (owner's guide) and this file added, so nothing depends on memory.

## Ideas turned down, and why

- **RAID:** not possible from a phone app, and not needed; separate full copies per drive instead.
- **Network sync:** the owner wants cable only.
- **Paying for an Apple Developer membership, TestFlight, App Store, Play Store:** not for a personal app. May be revisited if the app is published.
- **Renaming existing `.baykeep` files or `_baykeep.json`:** risks existing backups for no safety gain.
- **Moving trashed files into a trash folder on the drive:** a date in the record is safer on a cable that can drop out.
- **Automatically keeping or removing files the other phone deleted:** the owner wants to be asked each time.
