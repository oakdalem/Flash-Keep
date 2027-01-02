# Flash Keep user guide

How to use every part of Flash Keep. For changing the code, read [DEVELOPMENT.md](DEVELOPMENT.md). For why things work the way they do, read [DECISIONS.md](DECISIONS.md).

## Before you start

- **Stage:** Flash Keep Decrypt (the computer app) is in beta and the phone apps are in alpha. The version number says the stage: 0.0.x is alpha, 0.1.x is beta, 1.0 is stable.
- **Getting it:** the Android APK and the computer apps are on the [Releases page](https://github.com/oakdalem/FlashKeep/releases). The iPhone app is built from source (see Building the phone app).
- **Help, bugs and ideas:** join the [Discord](https://discord.gg/WUsvExr7zG). It is the recommended place for bug reports, feature requests, questions and announcements. The code is at [github.com/oakdalem/FlashKeep](https://github.com/oakdalem/FlashKeep), and donations go through [GitHub Sponsors](https://github.com/sponsors/oakdalem). All three links are at the bottom of the phone app's **Drives** screen and at the top of the computer app; they open in your browser, the apps themselves never go online.
- **Cost:** free, under the GNU General Public License version 3, and paid for by donations only. A website and App Store or Google Play releases depend on donations covering their cost; bug fixes and small improvements continue either way.

## Six things never to forget

1. **Write the recovery key on paper.** It is the only way into the encrypted files. Find it on the **Drives** screen: **Recovery key** → **Show recovery key**. Without it, and without a phone that still has the app, the encrypted backups cannot be opened by anyone.
2. **Do not uninstall the app** before the recovery key is written down. Uninstalling erases the key stored on the phone and the few files the app holds itself (see What the app holds itself). Installing a newer version over the app is safe.
3. **If you build the Android app yourself, keep a copy of `~/.flashkeep/flashkeep.keystore`** somewhere other than the computer that built it. It is not the encryption key: it is the signing stamp that lets a new build install over the old one. Without it the next build needs an uninstall first (see 2), then typing the recovery key back in.
4. **Every phone needs the same recovery key** to share a drive (**Drives** → **Recovery key** → **Enter a key from another phone**).
5. **Update every phone and the computer app before switching on anything under "Hide on the drives"**, and keep them on the same version when they share a drive.
6. **Format drives as exFAT.** Both iPhone and Android write it. FAT32 cannot hold a file over 4 GB; NTFS is read-only on phones.

## Drives that work

Anything the phone can read and write when it is plugged in by cable and that holds files and folders: flash drives, SD cards in a reader, SSDs and hard drives. Format it as exFAT. A hard drive may need its own power (a powered hub or enclosure), because a phone often cannot run one by itself.

There is no limit on the number of drives: as many as the phone shows at once can be plugged in through a hub. A drive is a folder you choose in the phone's own file picker, so a network folder that shows up there can be chosen too. That is untried: Flash Keep is made for drives on a cable, never connects to a network itself, and two phones must not back up to the same network folder at the same moment.

## What the app does, in short

- Backs up files, folders and the whole photo library to drives plugged into the phone by cable. No account, no internet, no server. Its Discord, GitHub and Sponsors links, at the bottom of the **Drives** screen, open in the phone's browser.
- One drive at a time. Any number of drives; each holds its own full copy. With several plugged in at once (through a hub), **Back up all plugged-in drives** (the button says how many) does them one after another.
- Unchanged files are skipped. So is a file you moved to another folder or renamed on the phone: the drive already holds its data, so the backup only notes the new place and copies nothing (see **Moving and renaming files** below). A changed file is written again and the old one is kept as an older version: as many per file as you choose, from 0 to 10. When a file has more older versions than that, the oldest is deleted from the drive for good at once; it does not go to the trash.
- Encrypted with AES-256-GCM unless a file or folder is set to stay readable.
- Deleted files go to a trash on the drive for 30, 60 or 90 days.
- iPhone and Android are the same app and read the same drives.
- Flash Keep Decrypt on a computer opens a drive without a phone.

## Everyday use

**First time:** the app opens empty, with no files and no drives. Plug in a drive and press **Add a drive** on the first screen (or on the **Drives** screen); the folder picker opens, and you choose the drive or a folder on it. While the app reads what is already there it shows a spinner and "Reading (drive name)". A full drive can take a moment.

**A backup session, start to finish.** Nothing on the phone is checked by itself, so each step is yours:

1. Open the app and press **Add → All photos**, so photos taken, changed or deleted since last time are picked up.
2. Press **Add → A folder** and choose each folder you back up again, for the same reason.
3. Plug in a drive and wait until the app shows it (drives are the one thing the app looks for by itself). It looks every few seconds, and only while the app is open on the screen: with the app in the background or the phone locked it checks nothing, and it looks again the moment you return to it. Only drives already added are found this way; a new drive is added once by hand.
4. Press **Back up**.

A backup copies what is on the app's list as it stands. Skip steps 1 and 2 and it still runs, but it does not know about photos or files that were added or deleted since.

**Add things to back up** (first screen, **Add**): **All photos**, **Choose photos**, **A folder**, **Files**.

**Photos and folders are never copied onto the phone.** Photos stay in the photo library and a folder's files stay in their folder; the app remembers where they are and reads them when it backs up, so a 200 GB folder takes no extra space on the phone. Adding a folder is quick whatever its size, because the files are only listed, not read.

While something is being added, the bottom of the first screen says so, with a running count of files for a folder. A big folder can take a moment; keep the app open until the message goes away.

- **All photos:** on iPhone this is the whole photo library. On Android it is the pictures and videos in the phone's camera, picture and video folders (**DCIM**, **Pictures**, **Movies**, on the phone or an SD card). A picture or video kept anywhere else, such as **Documents** or **Download**, is an ordinary file: add its folder with **A folder**, and it is backed up there, once.
  - **Press it again at each session.** It is the only time the app looks at your photos: new and changed ones join the backup, and ones deleted in the phone's photo app leave the list. Nothing is looked at when the app opens or when a backup starts.
  - If the phone still holds photos you removed from the app earlier (**From the app only**), the app asks first: **Leave out** keeps them out of the backup, **Bring back** backs them up again. Every other photo is added either way.
  - Folders you made inside the photo folders (an album folder inside **DCIM**, **Pictures** or **Movies**) are included, but the folders themselves are not kept: every photo and video goes straight into `Photos/` on the drive. When two have the same file name, the second gets a short ID added to its name, so neither replaces the other. Only pictures and videos are taken; any other kind of file lying in those folders is added with **A folder** or **Files**.
- **A folder** is read when you add it. To pick up files that were added, changed or deleted in it since, add the same folder again with **Add → A folder**: unchanged files are skipped, new and changed ones join the backup, and files no longer in it leave the list. Nothing is copied twice. This is the same on iPhone and Android.
- If the folder still holds files you deleted in the app earlier, the app asks whether to **Leave out** or **Bring back** before adding them (see Deleting and the trash).
- **A folder:** if a notice on the first screen asks you to choose a folder again (it names the folder), press **Choose** on it and pick the same folder. iPhone forgets a chosen folder when the app closes; Android normally remembers. Until then the folder's files are listed but a backup skips them and says they couldn't be read.

**What the app holds itself.** Only these, each as a single copy that takes its own size in space on the phone:

- **Files** on iPhone: the phone hands a single picked file to an app as a copy, so that copy lives in the app. To keep nothing in the app, put the files in a folder and use **A folder** instead.
- **Files** on Android, only for a file picked from somewhere other than the phone's storage or an SD card (a cloud app, for example). A file in the phone's storage or on an SD card stays where it is.
- **Choose photos**, only when the app has no access to the photo library: the phone then hands over copies. With access, the photos are read from the library.
- On iPhone, a file with no folder that is added from a drive (**Not on this phone**, or **Put back** from the trash). iPhone forgets a chosen folder when the app closes and has no way to ask for a single file again, so that one file is held in the app. Files that belong to a folder, and every file on Android, are never held in the app.

Deleting one of these in the app removes that copy from the phone.

**Back up:** plug in one drive, open the app, press the big button. When it has finished, eject the drive before pulling the cable where the phone offers it (on Android: the drive's notification, **Eject**): a phone can still be holding the last writes in its memory, and a drive pulled too soon ends up with empty files. The screen stays on by itself until the backup ends, so the phone does not lock and stop it part way; keep the app open, do not press the power button, and for a long first backup keep the phone charged. The screen also stays on for every other step that works on a drive or reads what is on the phone: adding a folder, files, single photos or videos (from the moment their picker opens, since the phone may copy a long video as it closes) or **All photos**, adding or choosing a drive, **Recheck the drive**, restoring or opening a copy, emptying the trash and putting files back. It goes back to its normal timeout when the step ends. Each of these steps shows a spinner or a progress bar for as long as it runs: wait for it to finish before unplugging the drive or closing the app. **Stop**, under the progress bar, ends a backup early, for instance when the wrong drive is plugged in: the file being copied is finished first, so nothing is left half written, what was copied stays on the drive, and the next backup carries on from there. With **Back up all plugged-in drives** it also leaves the remaining drives alone. If it says **Choose the drive again**, press it and pick the drive's folder: iPhone forgets folder access when the app restarts; Android normally remembers: with no drive plugged in the first screen says it is looking for your drives, and when one is plugged in the app says it was found and uses it, whichever drive was used or tapped last. Tapping a drive that is not plugged in changes nothing while another one is.

**Find things:** the search field and folders on the first screen. Folders open in place.

**Open a file:** tap it, then **Open**. On its page each drive has **Open this copy** and **Save a readable copy**, and older copies are listed underneath as rows that open the same way.

**Restore:**
- One file: its page, **Save a readable copy**.
- Many, or a new phone: **Restore** on the first screen, or a drive's page → **Restore many at once**. Choose kinds of file and folders; photos and videos can go back into the photo library. The screen stays on by itself until it finishes, as it does during a backup; keep the app open.

**Select many:** **Select** on the first screen (or press and hold a row), then **Select all** if wanted. From there: remove them, or stop or start encrypting them.

## Moving and renaming files

Reorganising folders on the phone does not cost a second copy on the drive. At the next backup, a file found in a new folder or under a new name is matched with the copy the drive already holds, and the drive's list simply shows it in its new place, older versions included.

- The app, **Restore**, **Not on this phone** and Flash Keep Decrypt all show and restore the file in its new folder.
- On the drive itself the copy stays in the folder it was first written to, because moving files over a cable risks losing them. Only someone browsing the drive in a file manager sees the old place. When the file next changes, its new copy is written in the new folder.
- A file moved with its name and date unchanged is recognised without being read. A renamed file, or one whose date changed, is read and compared with the drive's copy first, which takes a moment for a big file.
- This applies to files and folders. Photos and videos in the photo library were already recognised wherever they come from.
- If the drive's list is ever lost, files are found again under the folders they sit in on the drive.

## Deleting and the trash

- **Delete in the app:** the file leaves the app's list and, at the next backup to each drive, moves to that drive's trash together with its older copies. For a photo or video the app asks: **From the app only**, **From Photos only** (the backup stays, good for freeing space) or **From both**. A photo removed from the app only comes back when you press **Add → All photos** and answer **Bring back**.
- **Delete in the phone's photo app:** noticed the next time you press **Add → All photos**. The photo then leaves the app's list, and the drive's copy goes to the trash at the next backup. Until then a backup just says the photo couldn't be read and leaves its copy on the drive alone.
- **Delete from a folder in the Files app:** noticed when that folder is added again with **Add → A folder**, on iPhone and Android alike. The file then leaves the app's list and the drive's copy goes to the trash at the next backup.
- **A file that stays in its folder** is not deleted from the folder when it is deleted in the app; the app only stops backing it up. When that folder is added again with **Add → A folder** and the file is still in it, the app asks first: **Leave out** leaves it out of the backup, **Bring back** backs it up again and takes its copy out of the trash at the next backup without copying it again. The rest of the folder is added either way.
- **Single picked files** must be deleted inside the app.
- **Trash length:** **Drives** screen → **Trash**: 30, 60 or 90 days (90 unless changed), and **Delete automatically** on or off (off unless changed). The days are counted from a date written on the drive, so two phones agree. The length and **Delete automatically** are settings the drive carries, so phones sharing a drive use the same ones (see Two phones, one drive).
- **Trash screen:** **Trash** on the first screen or on a drive's page. Each file shows how many of its days are left. **Put back** takes the file out of the trash and returns it to the phone, to the same places as **Not on this phone** below.
- **Deleting sooner:** on the Trash screen, the bin beside a file deletes that one for good, and **Empty the trash now** deletes them all, without waiting for the days to pass; useful when the trash holds a lot you are sure about. The app asks first, since it can't be undone: check that the files are on the phone or on another drive. A file still on this phone that another phone deleted is left out of **Empty the trash now** until you choose under **Deleted elsewhere**.
- The **Trash** screen lists files under their folders. Folders start closed, each showing how many files it holds: tap a folder's name to open it or close it again; **Put back** and the bin on a folder's row act on everything inside it, folders within it included.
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
- **Not on this phone:** files the other phone backed up are listed and can be added here with **Add**. Files in the trash are never offered. Files are listed under their folders. To deal with only some of them, press **Choose files**, tap files or a folder's name (a folder takes everything inside it), then **Add to this phone** or **Move to trash**. **Move to trash** is for files you no longer want, such as ones already deleted on the other phone: they leave the list at once, and their copies go to the trash on each drive at its next backup, where they stay until the trash is emptied. **Undo** works until that backup. The rest can then be added with **Add all**. Where an added file goes:
  - A photo or video from the photo library goes into the phone's photo library; the phone asks for access to it first. Without that access it is treated like any other file.
  - A file from a folder this phone already added goes back into that folder. If the first screen asks you to choose that folder again, do that first; until then the file is counted as not added.
  - Any other file goes into a folder you choose, once for all the files being added, with its folders kept. The app then reads it from there, like a folder added with **Add → A folder**. On Android, choose a folder in the phone's storage or on an SD card.
  - A file already there under the same name is never replaced: one of the same size is taken to be that file and listed, a different one is counted as not added.
  - The screen stays on until the last file is added. Backing out of the folder choice adds nothing and changes nothing.
- **Deleted elsewhere:** a file the other phone deleted, that this phone still has, waits for a choice: **Keep** (takes it out of the trash) or **Remove here too** (then asks whether to delete it from the photo library as well). Nothing happens to it until that choice is made.
- The same photo is recognised by its data, wherever it came from, so a photo restored from one drive is not backed up twice to another.

## Settings (Drives screen)

Times and dates have no setting here: both apps write them the way the phone or computer is set (12 or 24-hour clock, day or month first).

| Section | What it does |
| --- | --- |
| Drive list | Each drive has a short name with its own short id in small print (such as `ID 7K2M-9QXD`, saved on the drive, so every phone shows the same one), and **Choose again** and **Remove** under it. **Choose again** is for pointing a row at its own drive; if you pick a blank drive or one with a different ID, the app asks whether to **Add as a new drive** (the row stays as it is) or **Replace** that row with it (the row keeps its name and history). **Add a drive** is below the list. Tap a drive for its page: **Restore many at once**, **Recheck the drive**, **Rename**, **Trash**. |
| Older versions | **Older versions kept** per file: any number from 0 to 10 (10 unless changed). A lower number takes effect for a file the next time it changes. |
| Trash | 30, 60 or 90 days; **Delete automatically**. |
| Encryption | **Encrypt backups**, and the list of files and folders left unencrypted, each with **Encrypt** to undo it. |
| Recovery key | **Show recovery key**, with **Copy** under it; **Enter a key from another phone**, with **Paste** beside **Use this key**. A copied key stays in the phone's clipboard until something else is copied, so copy something else afterwards. |
| Hide on the drives | **File names**, **File sizes**, **Dates**: any mix, all off unless switched on. Only affects encrypted files written from then on. See thing 5 above. |
| Messages | How long in-app messages stay: 10, 20, 30 or 60 seconds, or until closed. 30 unless changed. Every message has an X. |
| Recent backups | One row, closed until you tap it. Inside, each drive is its own row that opens the same way, showing each backup's time and what it did. The last 10 backups of each drive are kept. **Clear history** inside a drive's row removes that drive's list, which is how a drive you removed or retired leaves this screen; **Clear all history**, shown when more than one drive is listed, removes every list. Both offer **Undo**, and both only clear the list on this phone: nothing on any drive changes. |

At the very bottom of the screen, under the FLASH KEEP name: the app's version and stage, and three links, **Discord**, **GitHub** and **Sponsors**, which open in the browser.

Under **Settings**, each section is one row showing its current value (for example "90 days, then deleted by hand"); tap it to open it in place.

**Recheck the drive** compares the app's list with what is really on the drive. Files deleted by hand on the drive are marked so the next backup writes them again; copies the record lost are listed again. It changes no file on the drive. Once the check is done it also compares settings with that drive and asks if any differ (see Two phones, one drive). While it runs, the drive's page shows a spinner and "Checking (drive name)"; a full drive can take a moment. If the check can't finish, the message says why: the app can't see the drive, a backup is running, the drive's list is locked with another phone's key, the list couldn't be read, or it couldn't be updated on the drive.

**Leaving a file unencrypted:** its page → **Encrypt this file** off, or Select mode for many. Such a file sits on the drive under its own name and opens on any computer without the app or the key.

## What a drive looks like in a file manager

- Your files in their own folders. Encrypted ones end in `.flashkeep`. A file you moved or renamed on the phone stays under the folder and name it was first written with, until it next changes; a file written later to a place such a copy still holds gets a number in its name, as in `a (2).pdf`. The app and Flash Keep Decrypt show every file under its current folder and name.
- `_versions/`: older copies, named with the date and time they were replaced.
- `_data/`: encrypted files under meaningless names, when **File names** is hidden.
- `_flashkeep.json` or `_flashkeep.sealed`: the drive's record of what is on it, including trash dates.
- `_flashkeep.spare.json` and `_flashkeep.spare.2.json` (or `_flashkeep.spare.sealed` and `_flashkeep.spare.2.sealed`): two spare copies of that record, used by themselves if the record is ever damaged. A backup replaces only one of them, so the other is never being written while the drive is in use. Leave them on the drive.
- `_flashkeep.settings.json`: the settings the phones sharing this drive use.

Deleting things by hand on the drive is allowed; run **Recheck the drive** afterwards. Do not rename or move things by hand.

## New phone, or lost phone

**New phone:** install the app, **Drives** → **Recovery key** → **Enter a key from another phone**, type the recovery key, plug in a drive and choose its folder, then **Restore**. If the drive's settings differ from the new phone's, the app offers them: choose **Use the drive's settings** to get back the settings the old phone had, without having to remember them.

**No phone at all:** use Flash Keep Decrypt on a computer (below) with the recovery key.

**No recovery key and no phone with the app:** encrypted files cannot be recovered. Files left unencrypted are still plain files on the drive.

## Flash Keep Decrypt (the computer app)

Opens a drive and saves readable copies to another folder. It never writes to the drive and never goes online; the **Discord**, **GitHub** and **Sponsors** links at the top of its window open those pages in your browser.

1. Start it, type the recovery key, choose the drive's backup folder.
2. The drive is shown as its folders, each with how many files it holds and their size. Click a folder to open or close it (**Open all folders** does them all; a drive with one folder starts with it open). Tick a folder to take everything in it, or tick single files; search opens every folder it finds something in. Older copies and trashed files can be shown or hidden. Then choose an output folder that is not on the drive and save.
3. **Open** on a row shows one file; that temporary copy is deleted when the app closes.
4. **Remember** keeps the key in the computer's own key store; **Forget** removes it. Only tick it on a computer that is yours.

Getting it: from the [Releases page](https://github.com/oakdalem/FlashKeep/releases), or built from this repository: `cd desktop`, then `./build.sh` on Linux or macOS. It makes one thing per system in `desktop/release/`: `FlashKeepDecrypt.exe` for Windows (a single file, nothing to install; it takes a few seconds to open because it unpacks itself each time), `FlashKeepDecrypt.AppImage` for Linux (a single file: allow it to run, then double-click) and `FlashKeepDecrypt.app` for Macs with an Apple chip. It needs Node.js and curl, plus 7-Zip for the Windows file (`brew install sevenzip`) and `mksquashfs` for the Linux file (`brew install squashfs`); `./build.sh windows`, `linux` or `mac` makes just one. If the AppImage will not start, install your system's FUSE package or run it with `--appimage-extract-and-run`. Without building anything: `npx -y electron .` in `desktop/`, or with no window at all `node desktop/cli.cjs <backup folder> <output folder>`.

- Windows says "unknown publisher": More info, Run anyway.
- macOS says the app is damaged: run `xattr -cr FlashKeepDecrypt.app`, then `codesign --force --deep --sign - FlashKeepDecrypt.app`, once.

## Building the phone app

**Android, on Linux or macOS** (tools shown with Homebrew; any install of Git, Node.js, Bun, Java 17 and the Android command-line tools works):

```sh
brew install git node openjdk@17 oven-sh/bun/bun
brew install --cask android-commandlinetools
git clone https://github.com/oakdalem/FlashKeep.git     # once; afterwards: git pull
./expo/build-apk.sh            # saves ~/FlashKeep.apk
./expo/build-apk.sh install    # also installs on a phone plugged in with USB debugging on
```

The first build takes 15 to 40 minutes and downloads several GB.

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
| "This drive's list of files is encrypted with another phone's key." when adding a drive | The drive hides file names, sizes or dates, so its list of files is encrypted, and this phone has a different key. **Drives** → **Recovery key** → **Enter a key from another phone**, type the key of the phone that made the drive, then add the drive again. |
| "That copy couldn't be opened. Check the drive and the recovery key." | The key on this phone is not the one the file was encrypted with, or the file is damaged. Enter the right key on the **Drives** screen. |
| The app seems stuck after choosing a drive or pressing **Recheck the drive** | It is reading the drive, which takes longer the fuller the drive is. Leave the drive plugged in and wait for the spinner to finish. |
| **Recheck the drive** says this phone's key doesn't open the drive's list of files | The drive hides names, sizes or dates and was backed up with a different key: by another phone, or by this phone before a key from another phone was entered (entering a key replaces the phone's own). On the **Drives** screen open **Recovery key**, tap **Enter a key from another phone** and enter the key the drive was backed up with, then recheck. A list that is damaged or could not be read whole is reported as unreadable instead, with the reason. |
| A drive's list of files is damaged (**Recheck the drive** asks to rebuild it; a backup, the trash or adding the drive says the list is damaged; the computer app says the list is empty or damaged) | The list the drive keeps of its files (`_flashkeep.sealed`, or `_flashkeep.json` when nothing is hidden) is empty or was cut off while being saved, and the drive has no usable spare copy of it (drives keep one, and the apps use it by themselves, so this is rare). Nothing is written to the drive until it is rebuilt. The backed-up files are untouched. Open the drive, tap **Recheck the drive** and choose **Rebuild the list**: the app reads the encrypted files on the drive and writes the list again. Files that were in that drive's trash come back as ordinary files, and files stored without encryption are listed again at the next backup. The first backup after a rebuild reads each file to compare it with the copy on the drive, which takes longer than usual, and copies only what is different. A file on the drive that is empty or cut short is left out of the rebuilt list, the app says how many, and the next backup writes those files again from the phone. The list is not rebuilt only when this phone's key opens none of the drive's files. |
| A drive shows as another drive, or lights up under another drive's name | It carries that drive's ID in its `_flashkeep.settings.json`. Tap **Add a drive**, pick it, and answer **No, a different drive**: it gets an ID and a row of its own. |
| **Choose again** was pressed, but the drive picked is a new one | The app says the drive doesn't look like that row. Answer **Add as a new drive**: it gets a row and an ID of its own, and the other drive stays on the list. |
| Two drives show the same ID | One drive is a copy of the other, made on a computer, so it carries the same ID. Plug in only the copy, tap **Choose again** under its row (or **Add a drive** if it has no row), and when the app asks whether it is the other drive, answer **No, a different drive**. It gets an ID of its own; nothing else on it changes. |
| Deleted something on the drive by hand | **Recheck the drive**, then back up. |
| A file over 4 GB will not copy | The drive is FAT32. Reformat as exFAT (this erases the drive). |
| A new Android build will not install over the app | It was signed with a different keystore. Use the saved copy of `~/.flashkeep/flashkeep.keystore`. |
| A build stops with `npm error EACCES: permission denied` under `~/.npm` | Something was once installed with `sudo npm`, which left files there that your user cannot change. Run `sudo chown -R $(id -u):$(id -g) ~/.npm` once, then build again. |
| iPhone app stops opening after a week | Free signing expired. Build again; data stays. |
