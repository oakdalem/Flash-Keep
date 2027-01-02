# Flash Keep design decisions

Why Flash Keep works the way it does, and the ideas that were turned down. The rules as they stand are in [DEVELOPMENT.md](DEVELOPMENT.md); how to use the app is in [GUIDE.md](GUIDE.md).

## Storage

- **Cable only, no network.** The backup is something you hold. Nothing leaves the phone except onto a drive plugged into it. The Android app asks for no network permission at all, so the phone itself guarantees it; only development builds keep it, to load code from the computer.
- **No RAID; each drive is its own full copy.** A phone app cannot set up RAID, and separate full copies survive the loss of any drive and can be kept in different places.
- **One drive per backup.** A run adds what is new, rewrites what changed and skips the rest. Several drives on a hub can be backed up with one tap, but still one after another, never two written at once: a hub shares one cable and its power, and a run that stops then touches a single drive.
- **Older versions are a number the person picks, 0 to 10 per file.** Enough history to undo a mistake without a drive filling up unnoticed.
- **A backup never writes over a file it does not know.** If the drive's record is lost or a file was put on the drive by hand, the same data is adopted and different data is kept as an older version.
- **A moved or renamed file is recognised, not copied again.** Reorganising folders used to write every file a second time and leave the first in the trash. Now the record takes the file up under its new place and the copy stays where it is on the drive: nothing is moved over a cable that can drop out, and no data is written. The price is that the drive's own folders can differ from the app's until a file next changes; the app and the computer app always show the app's folders. Only a file in the trash that this phone no longer lists can be matched, so a file another phone still lists is never taken away from it.
- **An unreadable drive is an error, never "empty".** iOS forgets access to a drive's folder when the app restarts. Treating that as an empty drive once wiped the record of what was backed up, so a drive now counts as reachable only when its folder can be listed.
- **Every copy on a drive stays reachable.** Files and older versions the record lost are found again by looking at the drive itself.
- **The phone keeps no second copy of what it backs up.** Photos are read from the library and folders from where they are; a backup tool that needs as much free space again as the data it protects is no use on a full phone. The price is that an iPhone has to be shown a folder again after the app closes. The exception is a file picked on its own: on iPhone it is always copied into the app, once, and on Android only when it is picked from another app, such as a cloud drive. A file brought back off a drive follows the same rule: it goes into the photo library, its own folder or a folder the person chooses, and only a file with no folder, on iPhone, is held in the app.
- **A picked file is told apart by size and date, not by reading it.** Reading every file when it is added made a large folder slow and closed the app. The data is compared only when the date changed and the size did not, so the same data is still never written twice.
- **Folders are not watched; a folder is added again to pick up changes.** Looking at added folders by itself was tried on Android, which keeps access to a chosen folder, and taken out: it could not be made dependable across phones, and a look that silently misses a folder is worse than none. Adding the folder again is one tap, behaves the same on iPhone and Android, skips what is unchanged, and sends what left the folder to the drive's trash, never straight to deletion.
- **Nothing on the phone is checked by itself.** The app does not look at the photo library when it opens or when a backup starts, and the first screen has no pull-down check. **All photos** and **A folder** are the only looks, each one pressed by the person, and each asks before bringing back something deleted in the app earlier. One way to do it is easier to learn than three, and nothing joins or leaves a backup without a choice. Plugged-in drives are the exception: the app keeps looking for those by itself, because that prevents backing up to the wrong drive.
- **The drive keeps a spare copy of its list.** The list holds what the files themselves cannot say: what is in the trash and since when. Marking each file or moving trashed files into a folder would mean rewriting or moving data over the cable, so the list is saved twice instead, the spare only after the list itself is safe. A damaged list is then read from the spare and nothing is lost. There are two spares and a run of saves replaces only one: a phone can hold recent writes in memory, and a cable pulled then empties every file written in those moments, list and spare alike (seen on Android). The spare left alone is one save session old, and the files written since are found again on the drive. Every save of the list is also read back off the drive and compared, because the size a phone reports straight after a write can come from its memory.
- **An empty list is rebuilt only on request.** A drive's list that is empty or was cut off while being saved is never treated as an empty drive, because that would make every file look new. When the spare is unusable too, rechecking the drive offers to rebuild it from the files on the drive; trash dates are lost, the files are not. One empty or cut-short file does not stop a rebuild: it is left out and counted, and only a key that opens none of the drive's files is reported as the wrong key. A rebuilt list no longer knows each file's size and date, so the first backup after it compares the data of each file with the copy on the drive (`syncToDrive` in `expo/lib/sync.ts`) and writes only what really differs.

## Trash

- **Deleting is slow on purpose.** A deleted file goes to the drive's trash for 30, 60 or 90 days, to guard against impulse deletions.
- **The drive holds the clock.** The trash date is written in the drive's own record, because several phones can share a drive and must agree.
- **Nothing is moved on the drive.** The trash is a date in the record, not a folder: moving files over a cable that can drop out risks losing them.
- **Deleting in the phone's photo app counts.** People delete photos there, back up every week or two, and should not have to find the same files again on each drive. Pressing **All photos** again is what notices it.
- **Deleting for good is by hand unless switched to automatic.**
- **The wait can be cut short, but only by hand and after a warning.** The days guard against impulse deletions and set when automatic deleting acts; they are not a lock. Waiting months for the space of files that are known to be safe elsewhere helps nobody.

## Several phones

- **The same photo is recognised by its data**, not its name or library id, which differ on every phone and change when a photo is restored.
- **A file another phone deleted waits for a choice** (Keep or Remove here too) on a phone that still has it. Neither automatic answer is safe.
- **Files another phone added are offered, not pushed** onto this phone.
- **The drive carries the settings, and a phone asks before following them.** Phones with different settings undo each other's work on a shared drive, and someone setting up a new phone will not remember what the lost one used. The drive is the one thing every phone sees, so it holds them. A phone still asks before adopting a change, because a drive can be altered by anyone who holds it.
- **A file this phone never held can be sent to the trash from Not on this phone.** A file deleted on one phone before the other ever added it would otherwise be offered there for good, with adding it as the only way to clear it. It is marked the same way as a file deleted in the app, so nothing is written until a backup and every drive that holds it trashes it in turn.

## Encryption

- **Only standard encryption.** AES-256-GCM from the operating system's own library on every platform; the project contains no cipher code.
- **The recovery key is the key.** It is random, not derived from a password, so there is nothing to guess. The cost: lose the key and every phone that holds it, and the encrypted files are gone.
- **Files are sealed in 4 MB pieces** so a large video never sits in memory, with each piece tied to its file and place (`BKP2`) so a file cut short, reordered or spliced is refused.
- **Hiding names, sizes and dates is optional and off by default.** With it off, a drive is easy to browse in any file manager; with it on, the drive says almost nothing but can only be understood with the key.
- **Files can be left unencrypted on purpose**, for things that are already encrypted or must open anywhere.

## Apps

- **iOS and Android are one app from one codebase** and write the same drives.
- **A drive's ID is saved on the drive, not taken from its folder or address.** An iPhone gives two drives with the same volume and folder names one address, and Android names a drive's address after its volume serial number, which two drives can share, so on neither phone can the address say which drive is plugged in. Each drive carries a random name, shown as a short ID that is the same on every phone; a drive without that name is never taken for another, and the app asks when a drive being added carries an ID it already knows. **Choose again** asks as well when the drive picked is blank or carries an ID no row has (add it as a new drive, or replace that row): a wrong tap would otherwise turn a listed drive into another one under the old name.
- **A separate decrypt-only computer app**, for when no phone is at hand. It never writes to the drive and never goes online (its three links open in the browser), so it is safe to point at the only copy of a backup.
- **No account, no server, no app store needed.** The app can be built from source and installed directly.
- **One download per system.** The computer app is a single `.exe` on Windows, a single `.AppImage` on Linux and a `.app` for Apple-chip Macs, all made by one script from this repository. Simple to get and to run matters most for a tool used in an emergency.
- **Documentation changes with the code**, in the same change.
- **The screen stays on during every step on a drive and every read of a folder or the photo library, with no switch.** A phone that locks itself suspends the app and stops the work part way, which nobody wants with a lot of data, so there is nothing to choose. It is let go the moment the step ends or stops. Looking for plugged-in drives in the background does not hold it, or the screen would never turn off.
- **Stop ends a backup between two files, never in the middle of one.** A backup started on the wrong drive has to be stoppable, but a copy cut off part way would leave a half-written file on the drive. So the file in hand is finished, the drive's record is saved, and the rest waits for the next backup; automatic trash cleanup is skipped in a stopped run.
- **Times and dates follow the device, with no switch in the app.** A 12 or 24-hour clock and day or month first are whatever the phone or computer is set to, as in every other app on it. Only what is shown changes; dates in file names on the drive keep one fixed form so every phone reads them.
- **Backup history can be cleared by hand, per drive or all of it, and only on the phone.** Each drive keeps its last 10 backups, so a drive that was removed or retired would otherwise stay listed for good. Removing a drive does not clear its history by itself, because the drive may be added back.
- **The app opens empty.** Nothing on screen is ever something the person did not add.
- **An older version beyond the chosen number is deleted at once, not trashed.** The trash is for things a person deleted; the number of versions is a limit the person set, and keeping the extras for another 30 to 90 days would break it.

## Money and licence

- **Free, and paid for by donations only.** Bug fixes and small, obvious improvements continue regardless; a website and App Store or Google Play releases happen only when donations cover their cost (domain, hosting, store fees).
- **GNU General Public License, version 3.** Anyone can read, check and build the code, which matters for an app trusted with backups and encryption, and a changed version that is shared must stay open under the same licence. The name and icon are not part of the licence.
- **Discord is the place for bug reports and feature requests**, with chat and announcements; the apps link to it, to the repository and to the sponsors page. The links open in the browser, so the apps still never go online themselves.
- **The version number says the stage:** 0.0.x is alpha, 0.1.x is beta, 1.0 is stable. The computer app and the phone apps are numbered and released separately.
- **Releases:** the Android APK and the computer apps are published on the repository's Releases page. The iPhone app stays a build from source until an App Store release is funded.

## Turned down

- **RAID and network sync:** see Storage.
- **A trash folder on the drive:** see Trash.
- **A password-derived key:** weaker than a random key, and one more thing to forget.
- **A cipher or container format of the project's own beyond the thin piece layout:** see Encryption.
- **Automatically resolving another phone's deletions:** see Several phones.
