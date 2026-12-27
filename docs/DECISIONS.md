# Flash Keep design decisions

Why Flash Keep works the way it does, and the ideas that were turned down. The rules as they stand are in [DEVELOPMENT.md](DEVELOPMENT.md); how to use the app is in [GUIDE.md](GUIDE.md).

## Storage

- **Cable only, no network.** The backup is something you hold. Nothing leaves the phone except onto a drive plugged into it.
- **No RAID; each drive is its own full copy.** A phone app cannot set up RAID, and separate full copies survive the loss of any drive and can be kept in different places.
- **One drive per backup.** A run adds what is new, rewrites what changed and skips the rest.
- **Older versions are a number the person picks, 0 to 10 per file.** Enough history to undo a mistake without a drive filling up unnoticed.
- **A backup never writes over a file it does not know.** If the drive's record is lost or a file was put on the drive by hand, the same data is adopted and different data is kept as an older version.
- **An unreadable drive is an error, never "empty".** iOS forgets access to a drive's folder when the app restarts. Treating that as an empty drive once wiped the record of what was backed up, so a drive now counts as reachable only when its folder can be listed.
- **Every copy on a drive stays reachable.** Files and older versions the record lost are found again by looking at the drive itself.

## Trash

- **Deleting is slow on purpose.** A deleted file goes to the drive's trash for 30, 60 or 90 days, to guard against impulse deletions.
- **The drive holds the clock.** The trash date is written in the drive's own record, because several phones can share a drive and must agree.
- **Nothing is moved on the drive.** The trash is a date in the record, not a folder: moving files over a cable that can drop out risks losing them.
- **Deleting in the phone's photo app counts.** People delete photos there, back up every week or two, and should not have to find the same files again on each drive.
- **Deleting for good is by hand unless switched to automatic.**

## Several phones

- **The same photo is recognised by its data**, not its name or library id, which differ on every phone and change when a photo is restored.
- **A file another phone deleted waits for a choice** (Keep or Remove here too) on a phone that still has it. Neither automatic answer is safe.
- **Files another phone added are offered, not pushed** onto this phone.
- **The drive carries the settings, and a phone asks before following them.** Phones with different settings undo each other's work on a shared drive, and someone setting up a new phone will not remember what the lost one used. The drive is the one thing every phone sees, so it holds them. A phone still asks before adopting a change, because a drive can be altered by anyone who holds it.

## Encryption

- **Only standard encryption.** AES-256-GCM from the operating system's own library on every platform; the project contains no cipher code.
- **The recovery key is the key.** It is random, not derived from a password, so there is nothing to guess. The cost: lose the key and every phone that holds it, and the encrypted files are gone.
- **Files are sealed in 4 MB pieces** so a large video never sits in memory, with each piece tied to its file and place (`BKP2`) so a file cut short, reordered or spliced is refused.
- **Hiding names, sizes and dates is optional and off by default.** With it off, a drive is easy to browse in any file manager; with it on, the drive says almost nothing but can only be understood with the key.
- **Files can be left unencrypted on purpose**, for things that are already encrypted or must open anywhere.

## Apps

- **iOS and Android are one app from one codebase** and write the same drives.
- **A drive's ID is saved on the drive, not taken from its folder or address.** An iPhone gives two drives with the same volume and folder names one address, so the address cannot say which drive is plugged in. Each drive carries a random name, shown as a short ID that is the same on every phone; a drive without that name is never taken for another, and the app asks when a drive being added carries an ID it already knows.
- **A separate decrypt-only computer app**, for when no phone is at hand. It never writes to the drive and never goes online (its two help links open in the browser), so it is safe to point at the only copy of a backup.
- **No account, no server, no app store needed.** The app can be built from source and installed directly.
- **One download per system.** The computer app is a single `.exe` on Windows, a single `.AppImage` on Linux and a `.app` for Apple-chip Macs, all made by one script from this repository. Simple to get and to run matters most for a tool used in an emergency.
- **Documentation changes with the code**, in the same change.
- **The app opens empty.** Early builds showed example files and drives; they were removed so nothing on screen is ever something the person did not add.
- **An older version beyond the chosen number is deleted at once, not trashed.** The trash is for things a person deleted; the number of versions is a limit the person set, and keeping the extras for another 30 to 90 days would break it.

## Money and licence

- **Free, and paid for by donations only (December 27, 2026).** A paid store app with a trial and a subscription was considered and dropped: the app runs offline and costs nothing to run, and restoring a backup must never sit behind a payment. Bug fixes and small, obvious improvements continue regardless; a website and App Store or Google Play releases happen only when donations cover their cost (domain, hosting, store fees).
- **GNU General Public License, version 3.** Anyone can read, check and build the code, which matters for an app trusted with backups and encryption, and a changed version that is shared must stay open under the same licence. The name and icon are not part of the licence.
- **Discord is the place for bug reports and feature requests**, with chat and announcements; the apps link to it and to the repository. The links open in the browser, so the apps still never go online themselves.
- **Stages:** the computer app is stable; the phone apps are alpha (iPhone tested intensively, Android little) until both have had a long trial.
- **Releases from version 1:** the Android APK and the computer apps are published on the repository's Releases page. The iPhone app stays a build from source until an App Store release is funded.

## The name

The project's working name was Baykeep until December 24, 2026, when it became Flash Keep. Nothing in a released version uses the old name, and the app does not read drives written by those early development builds. A web search that day found no app or product named exactly "Flash Keep"; trademark registers were not searched.

## Turned down

- **RAID and network sync:** see Storage.
- **A trash folder on the drive:** see Trash.
- **A password-derived key:** weaker than a random key, and one more thing to forget.
- **A cipher or container format of the project's own beyond the thin piece layout:** see Encryption.
- **Automatically resolving another phone's deletions:** see Several phones.
- **A Flatpak and an Intel Mac build of the computer app.** Dropped to keep one download per system; the AppImage needs no install and no large runtime to build.
