# Flash Keep user guide

How to use every part of Flash Keep. For changing the code, read [DEVELOPMENT.md](DEVELOPMENT.md). For why things work the way they do, read [DECISIONS.md](DECISIONS.md).

## Before you start

- **Stage:** Flash Keep Decrypt (the computer app) is stable. The phone apps are in alpha: the iPhone app has been tested intensively, the Android app only a little. Try a small file first, and do not make Flash Keep the only copy of anything yet.
- **Getting it:** from version 1 on, the Android APK and the computer apps are on the [Releases page](https://github.com/oakdalem/Flash-Keep/releases). The iPhone app is built from source (see Building the phone app).
- **Help, bugs and ideas:** join the [Discord](https://discord.gg/WUsvExr7zG). It is the recommended place for bug reports, feature requests, questions and announcements. The code is at [github.com/oakdalem/Flash-Keep](https://github.com/oakdalem/Flash-Keep). Both links are in the phone app (**Drives** → **About and help**) and in the top bar of the computer app; they open in your browser, the apps themselves never go online.
- **Cost:** free, under the GNU General Public License version 3, and paid for by donations only. A website and App Store or Google Play releases depend on donations covering their cost; bug fixes and small improvements continue either way.

## Six things never to forget

1. **Write the recovery key on paper.** It is the only way into the encrypted files. Find it on the **Drives** screen: **Recovery key** → **Show recovery key**. Without it, and without a phone that still has the app, the encrypted backups cannot be opened by anyone.
2. **Do not uninstall the app** before the recovery key is written down. Uninstalling erases the key stored on the phone and the app's own copies of files. Installing a newer version over the app is safe.
3. **If you build the Android app yourself, keep a copy of `~/.flashkeep/flashkeep.keystore`** somewhere other than the computer that built it. It is not the encryption key: it is the signing stamp that lets a new build install over the old one. Without it the next build needs an uninstall first (see 2), then typing the recovery key back in.
4. **Every phone needs the same recovery key** to share a drive (**Drives** → **Recovery key** → **Enter a key from another phone**).
5. **Update every phone and the computer app before switching on anything under "Hide on the drives"**, and keep them on the same version when they share a drive.
6. **Format drives as exFAT.** Both iPhone and Android write it. FAT32 cannot hold a file over 4 GB; NTFS is read-only on phones.

## What the app does, in short

- Backs up files, folders and the whole photo library to USB drives plugged into the phone by cable. No account, no internet, no server.
- One drive per backup. Any number of drives; each holds its own full copy.
- Unchanged files are skipped. A changed file is written again and the old one is kept as an older version: as many per file as you choose, from 0 to 10. When a file has more older versions than that, the oldest is deleted from the drive for good at once; it does not go to the trash.
- Encrypted with AES-256-GCM unless a file or folder is set to stay readable.
- Deleted files go to a trash on the drive for 30, 60 or 90 days.
- iPhone and Android are the same app and read the same drives.
- Flash Keep Decrypt on a computer opens a drive without a phone.

## Everyday use

**First time:** the app opens empty, with no files and no drives. Plug in a drive and press **Add a drive** on the first screen (or on the **Drives** screen); the folder picker opens, and you choose the drive or a folder on it. While the app reads what is already there it shows a spinner and "Reading (drive name)". A full drive can take a moment.

**Add things to back up** (first screen, **Add**): **All photos**, **Choose photos**, **A folder**, **Files**.

**Back up:** plug in one drive, open the app, press the big button. If it says **Choose the drive again**, press it and pick the drive's folder: iPhone forgets folder access when the app restarts; Android normally remembers.

**Find things:** the search field and folders on the first screen. Folders open in place.

**Open a file:** tap it, then **Open**. On its page each drive has **Open this copy** and **Save a readable copy**, and older copies are listed underneath as rows that open the same way.

**Restore:**
- One file: its page, **Save a readable copy**.
- Many, or a new phone: **Restore** on the first screen, or a drive's page → **Restore many at once**. Choose kinds of file and folders; photos and videos can go back into the photo library.

**Select many:** **Select** on the first screen (or press and hold a row), then **Select all** if wanted. From there: remove them, or stop or start encrypting them.

## Deleting and the trash

- **Delete in the app:** the file leaves the phone and, at the next backup to each drive, moves to that drive's trash together with its older copies. For a photo or video the app asks: **From the app only**, **From Photos only** (the backup stays, good for freeing space) or **From both**.
- **Delete in the phone's photo app:** noticed at the next backup, and the drive's copy goes to the trash.
- **Delete from a folder in the Files app:** only noticed when that folder is added again with **Add → A folder**.
- **Single picked files** must be deleted inside the app.
- **Trash length:** **Drives** screen → **Trash**: 30, 60 or 90 days (90 unless changed), and **Delete automatically** on or off (off unless changed). The days are counted from a date written on the drive, so two phones agree. Each phone has its own setting for the length.
- **Trash screen:** **Trash** on the first screen or on a drive's page. **Put back** takes the file out of the trash and returns it to the phone (a photo goes back into the photo library).
- Nothing is moved on the drive when a file is trashed; the drive's record just carries the date. Files in the trash still take up space until deleted for good.
- On Android, deleting from the gallery through Flash Keep is permanent on the phone (it skips the gallery app's own trash). The drive's trash still holds the backup.

## Two phones, one drive

- Both phones need the same recovery key.
- **The drive carries the settings, so every phone sharing it ends up set the same**, however many phones there are. The settings that matter are Older versions, Trash, Encryption (with the list left unencrypted) and Hide on the drives; Messages stays per phone.
  - The app compares its settings with the drive's at three moments only: when you choose a drive (**Add a drive** or **Choose again**), right before every backup, and when you press **Recheck the drive**. Settings that match are left alone.
  - Changing a setting in the app writes nothing to a drive by itself. The drive gets the change, after the question below, the next time you choose it, back up to it or recheck it.
  - If anything differs, whether another phone changed it or you changed it on this phone, the app lists each difference and asks: **Use the drive's settings** (this phone changes to match) or **Keep this phone's settings** (the drive changes, and the other phones are asked at their next backup). Either way the result is saved on the drive and on this phone.
  - The question appears when you choose a drive, tap **Back up** or press **Recheck the drive**, with the drive plugged in; changing a setting on the Drives screen asks nothing by itself.
  - With several drives, each drive carries its own copy, updated when you back up to it.
- **Not on this phone:** files the other phone backed up are listed and can be added here with **Add**. Files in the trash are never offered.
- **Deleted elsewhere:** a file the other phone deleted, that this phone still has, waits for a choice: **Keep** (takes it out of the trash) or **Remove here too** (then asks whether to delete it from the photo library as well). Nothing happens to it until that choice is made.
- The same photo is recognised by its data, wherever it came from, so a photo restored from one drive is not backed up twice to another.

## Settings (Drives screen)

| Section | What it does |
| --- | --- |
| Drive list | Each drive has a short name with its own short id in small print (such as `ID 7K2M-9QXD`, saved on the drive, so every phone shows the same one), and **Choose again** and **Remove** under it. **Add a drive** is below the list. Tap a drive for its page: **Restore many at once**, **Recheck the drive**, **Rename**, **Trash**. |
| Older versions | **Older versions kept** per file: any number from 0 to 10 (10 unless changed). A lower number takes effect for a file the next time it changes. |
| Trash | 30, 60 or 90 days; **Delete automatically**. |
| Encryption | **Encrypt backups**, and the list of files and folders left unencrypted, each with **Encrypt** to undo it. |
| Recovery key | **Show recovery key**; **Enter a key from another phone**. |
| Hide on the drives | **File names**, **File sizes**, **Dates**: any mix, all off unless switched on. Only affects encrypted files written from then on. See thing 5 above. |
| Messages | How long in-app messages stay: 10, 20, 30 or 60 seconds, or until closed. 30 unless changed. Every message has an X. |
| About and help | The version and stage of the app, **Join the Discord** and **Code on GitHub** (both open in the browser). |
| Recent backups | Each run with its time and which drive. |

Under **Settings**, each section is one row showing its current value (for example "90 days, then deleted by hand"); tap it to open it in place.

**Recheck the drive** compares the app's list with what is really on the drive. Files deleted by hand on the drive are marked so the next backup writes them again; copies the record lost are listed again. It changes no file on the drive. Once the check is done it also compares settings with that drive and asks if any differ (see Two phones, one drive). While it runs, the drive's page shows a spinner and "Checking (drive name)"; a full drive can take a moment.

**Leaving a file unencrypted:** its page → **Encrypt this file** off, or Select mode for many. Such a file sits on the drive under its own name and opens on any computer without the app or the key.

## What a drive looks like in a file manager

- Your files in their own folders. Encrypted ones end in `.flashkeep`.
- `_versions/`: older copies, named with the date and time they were replaced.
- `_data/`: encrypted files under meaningless names, when **File names** is hidden.
- `_flashkeep.json` or `_flashkeep.sealed`: the drive's record of what is on it, including trash dates.
- `_flashkeep.settings.json`: the settings the phones sharing this drive use.

Deleting things by hand on the drive is allowed; run **Recheck the drive** afterwards. Do not rename or move things by hand.

## New phone, or lost phone

**New phone:** install the app, **Drives** → **Recovery key** → **Enter a key from another phone**, type the recovery key, plug in a drive and choose its folder, then **Restore**. If the drive's settings differ from the new phone's, the app offers them: choose **Use the drive's settings** to get back the settings the old phone had, without having to remember them.

**No phone at all:** use Flash Keep Decrypt on a computer (below) with the recovery key.

**No recovery key and no phone with the app:** encrypted files cannot be recovered. Files left unencrypted are still plain files on the drive.

## Flash Keep Decrypt (the computer app)

Opens a drive and saves readable copies to another folder. It never writes to the drive and never goes online; the **Discord** and **GitHub** buttons in its top bar open those pages in your browser.

1. Start it, type the recovery key, choose the drive's backup folder.
2. Search, tick what is wanted (older copies and trashed files can be shown or hidden), choose an output folder that is not on the drive, save.
3. **Open** on a row shows one file; that temporary copy is deleted when the app closes.
4. **Remember the key on this computer** keeps the key in the computer's own key store; **Forget the key** removes it. Only tick it on a computer that is yours.

Getting it: from the [Releases page](https://github.com/oakdalem/Flash-Keep/releases) from version 1 on, or built from this repository: `cd desktop`, then `./build.sh` on Linux or macOS. It makes one thing per system in `desktop/release/`: `FlashKeepDecrypt.exe` for Windows (a single file, nothing to install; it takes a few seconds to open because it unpacks itself each time), `FlashKeepDecrypt.AppImage` for Linux (a single file: allow it to run, then double-click) and `FlashKeepDecrypt.app` for Macs with an Apple chip. It needs Node.js and curl, plus 7-Zip for the Windows file (`brew install sevenzip`) and `mksquashfs` for the Linux file (`brew install squashfs`); `./build.sh windows`, `linux` or `mac` makes just one. If the AppImage will not start, install your system's FUSE package or run it with `--appimage-extract-and-run`. Without building anything: `npx -y electron .` in `desktop/`, or with no window at all `node desktop/cli.cjs <backup folder> <output folder>`.

- Windows says "unknown publisher": More info, Run anyway.
- macOS says the app is damaged: run `xattr -cr FlashKeepDecrypt.app`, then `codesign --force --deep --sign - FlashKeepDecrypt.app`, once.

## Building the phone app

**Android, on Linux or macOS** (tools shown with Homebrew; any install of Git, Node.js, Bun, Java 17 and the Android command-line tools works):

```sh
brew install git node openjdk@17 oven-sh/bun/bun
brew install --cask android-commandlinetools
git clone https://github.com/oakdalem/Flash-Keep.git     # once; afterwards: git pull
./expo/build-apk.sh            # saves ~/FlashKeep.apk
./expo/build-apk.sh install    # also installs on a phone plugged in with USB debugging on
```

The first build takes 15 to 40 minutes.

**iPhone, on a Mac with Xcode** (free Apple Account, so repeat every 7 days):

```sh
cd expo
bun install
npx expo run:ios --device --configuration Release
```

Pick the real phone by its name, not a model name (those are simulators). First time only: Xcode → Settings → Accounts, add the Apple Account; in Signing & Capabilities tick Automatically manage signing, choose the Personal Team and a unique Bundle Identifier; on the phone turn on Settings → Privacy & Security → Developer Mode. When the Mac asks for the login password many times in a row, answer each with **Always Allow**.

## When something goes wrong

| What you see | What to do |
| --- | --- |
| "Choose the drive again", or files say not backed up on a drive that has them | Plug the drive in and choose its folder again. The record on the drive is read back; nothing is lost. |
| The iPhone build stops with "Personal development teams ... do not support the Push Notifications capability" or "No profiles for ... were found" | The `ios` folder was made again (after a rename or a fresh copy), so the signing choices are gone. From `expo`, run `open ios/*.xcworkspace`. In Xcode click the blue project icon at the top of the left list, the app under Targets, then **Signing & Capabilities**: tick **Automatically manage signing**, choose the Personal Team, type a Bundle Identifier nobody else uses, and remove the **Push Notifications** row with its trash icon. Then run the build command again. |
| A backup stops with an error | The message names the file and the reason. Check the cable and that the drive has power (big spinning drives need a powered hub), then back up again: finished files are skipped. |
| "That copy couldn't be opened. Check the drive and the recovery key." | The key on this phone is not the one the file was encrypted with, or the file is damaged. Enter the right key on the **Drives** screen. |
| The app seems stuck after choosing a drive or pressing **Recheck the drive** | It is reading the drive, which takes longer the fuller the drive is. Leave the drive plugged in and wait for the spinner to finish. |
| Two drives show the same ID, or an unplugged one looked plugged in | The drives and the folders chosen on them have the same names, so the iPhone gives both one address, and an early build could put one drive's ID on the other. Plug in only the drive that shows the wrong ID, tap **Choose again** under its row (or **Add a drive** if it has no row), and when the app asks whether it is the other drive, answer **No, a different drive**. It gets an ID of its own; nothing else on it changes. The nicknames may now sit on the wrong drives: rename them on each drive's page. After that, a drive may show files waiting that the app listed as backed up: during the mix-up they were written to the other drive, and the next backup puts them on this one. |
| Deleted something on the drive by hand | **Recheck the drive**, then back up. |
| A file over 4 GB will not copy | The drive is FAT32. Reformat as exFAT (this erases the drive). |
| A new Android build will not install over the app | It was signed with a different keystore. Use the saved copy of `~/.flashkeep/flashkeep.keystore`. |
| A build stops with `npm error EACCES: permission denied` under `~/.npm` | Something was once installed with `sudo npm`, which left files there that your user cannot change. Run `sudo chown -R $(id -u):$(id -g) ~/.npm` once, then build again. |
| iPhone app stops opening after a week | Free signing expired. Build again; data stays. |

## What has and has not been tried for real

Reported working on real hardware: on an iPhone with a real drive, backup, skipping unchanged files, older versions, a full photo backup, restoring photos, the trash, and the encrypted form with file names hidden; on an Android phone with a USB drive, adding a drive and rechecking it; the computer app on macOS, Linux and Windows.

Not yet tried: an Android phone and an iPhone sharing one drive, and hiding sizes and dates. The full list is at the end of [DEVELOPMENT.md](DEVELOPMENT.md).

A safe first test of anything new: one small file, back it up, open it on the other phone and in the computer app, before trusting it with everything.
