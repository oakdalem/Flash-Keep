// The phone's side of the job: picking files and photos, keeping the app's own copy, and writing to a folder on the DAS.
import { isDrive } from "./drive-settings";
import { requireOptionalNativeModule } from "expo";
import type * as ClipboardModule from "expo-clipboard";
import type * as CryptoModule from "expo-crypto";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import type * as ImagePickerModule from "expo-image-picker";
import type * as KeepAwakeModule from "expo-keep-awake";
import type * as LocalizationModule from "expo-localization";

import type * as MediaLibraryModule from "expo-media-library/legacy";
import type * as SecureStoreModule from "expo-secure-store";
import { Platform } from "react-native";

import { readAbout, sealStream, unsealStream, WrongKey, type About, type Box } from "./seal";
import { styleOf, type TimeStyle } from "./format";
import { inGallery, isList, readList, RecordDamaged, spareSlot, writeList, type Drive, type SpareCopy } from "./sync";

const Crypto: typeof CryptoModule | null = requireOptionalNativeModule("ExpoCryptoAES") ? require("expo-crypto") : null;
const SecureStore: typeof SecureStoreModule | null = requireOptionalNativeModule("ExpoSecureStore")
  ? require("expo-secure-store")
  : null;

const MediaLibrary: typeof MediaLibraryModule | null = requireOptionalNativeModule("ExpoMediaLibrary")
  ? require("expo-media-library/legacy")
  : null;

const Localization: typeof LocalizationModule | null = requireOptionalNativeModule("ExpoLocalization")
  ? require("expo-localization")
  : null;

const KeepAwake: typeof KeepAwakeModule | null = requireOptionalNativeModule("ExpoKeepAwake") ? require("expo-keep-awake") : null;

const Clipboard: typeof ClipboardModule | null = requireOptionalNativeModule("ExpoClipboard") ? require("expo-clipboard") : null;

/** False where this build of the app cannot copy and paste by itself; typing and the keyboard's own paste still work. */
export const clipboardAvailable = Clipboard !== null;

/** Puts text where the phone's Paste finds it. False when it could not. */
export async function copyText(text: string): Promise<boolean> {
  if (!Clipboard) return false;
  try {
    return await Clipboard.setStringAsync(text);
  } catch {
    return false;
  }
}

/** What the phone last copied, or an empty text when there is nothing or it may not be read. */
export async function pastedText(): Promise<string> {
  if (!Clipboard) return "";
  try {
    return await Clipboard.getStringAsync();
  } catch {
    return "";
  }
}

/**
 * Holds the screen on, or lets it time out again. A phone that locks itself suspends the app and stops a backup part way,
 * so a backup holds the screen on for as long as it runs. Each reason is held separately: the screen may sleep again
 * only when every reason has been let go. Where the phone cannot do this the backup simply runs as before.
 */
export function keepScreenOn(reason: string, on: boolean) {
  if (!KeepAwake) return;
  try {
    const done = on ? KeepAwake.activateKeepAwakeAsync(reason) : KeepAwake.deactivateKeepAwake(reason);
    Promise.resolve(done).catch(() => {});
  } catch {}
}

/** Holds the screen on for as long as `work` takes, however it ends. */
export async function awake<T>(reason: string, work: () => Promise<T>): Promise<T> {
  keepScreenOn(reason, true);
  try {
    return await work();
  } finally {
    keepScreenOn(reason, false);
  }
}

/**
 * How this phone is set to write times and dates. The 12 or 24-hour switch is read from the phone itself, because the
 * language alone does not say it (an iPhone in US English can be set to 24 hours); the region decides day or month first.
 */
export function timeStyle(): TimeStyle {
  try {
    const locale = Localization?.getLocales()[0];
    const base = styleOf(locale?.languageCode && locale.regionCode ? `${locale.languageCode}-${locale.regionCode}` : locale?.languageTag);
    const hour24 = Localization?.getCalendars()[0]?.uses24hourClock;
    return typeof hour24 === "boolean" ? { ...base, hour24 } : base;
  } catch {
    return styleOf();
  }
}

/** False where the whole photo library cannot be read. */
export const libraryAvailable = MediaLibrary !== null;

/** False where this version of the app cannot encrypt yet. */
export const encryptionAvailable = Crypto !== null && SecureStore !== null;

export type Key = CryptoModule.AESEncryptionKey;

const KEY_NAME = "flashkeep.key";
const CHUNK = 4 * 1024 * 1024;
const RECORD = "_flashkeep.json";
// The drive's record, encrypted, once the person hides anything about their files. It then replaces the readable one.
const SEALED_RECORD = "_flashkeep.sealed";
// A second copy of the record, written after each save of the record itself and read when the record is damaged or gone.
const SPARE = "_flashkeep.spare.json";
const SPARE_SEALED = "_flashkeep.spare.sealed";
// The other spare. A save replaces only one of the two, so one always sits on the drive untouched (`spareSlot` in lib/sync.ts).
const SPARE2 = "_flashkeep.spare.2.json";
const SPARE2_SEALED = "_flashkeep.spare.2.sealed";
const SPARES = [
  { sealed: SPARE_SEALED, plain: SPARE },
  { sealed: SPARE2_SEALED, plain: SPARE2 },
] as const;
/** The drive's copy of the settings phones share; see lib/drive-settings.ts. */
const SETTINGS = "_flashkeep.settings.json";
const NOT_FILES = new Set<string>([RECORD, SEALED_RECORD, SETTINGS, SPARE, SPARE_SEALED, SPARE2, SPARE2_SEALED]);

let sealRecord = false;
/** Whether the record written to a drive is encrypted from now on. A drive whose record is already encrypted keeps it so. */
export function setRecordSealed(on: boolean) {
  sealRecord = on;
}

// On Android a chosen folder is not a path. It is an address the system's folder picker hands out
// (content://<provider>/tree/<folder id>), and a file inside it is that address plus /document/<folder id>/<path>.
// The app relies on that shape only for the system's own storage provider, the one USB drives appear under.
const SAF = Platform.OS === "android";
const DRIVES = "com.android.externalstorage.documents";

/** True where the phone keeps the app's way into a chosen folder after the app closes (Android). */
export const folderAccessKept = SAF;

/** Thrown when the chosen folder is somewhere the app can't write files by name. */
export class WrongPlace extends Error {}

/** Thrown when a drive's list of files is encrypted and this phone's key is missing or is not the one that locked it. */
export class KeyNeeded extends Error {}

const trim = (uri: string) => uri.replace(/\/+$/, "");

function docId(uri: string): string {
  const m = /\/document\/([^/]+)$/.exec(trim(uri)) ?? /\/tree\/([^/]+)$/.exec(trim(uri));
  return m ? plain(m[1]) : "";
}

function inside(root: string, path: string): string {
  if (!path) return trim(root);
  const id = docId(root);
  const base = trim(root).replace(/\/document\/[^/]+$/, "");
  return `${base}/document/${encodeURIComponent(id.endsWith(":") ? id + path : `${id}/${path}`)}`;
}

/** The name of a file or folder as people see it. */
function nameOf(item: { uri: string; name: string }): string {
  if (!SAF || !item.uri.startsWith("content:")) return plain(item.name);
  const id = docId(item.uri);
  return id.slice(Math.max(id.lastIndexOf("/"), id.lastIndexOf(":")) + 1);
}

const fileIn = (root: string, path: string) => (SAF ? new File(inside(root, path)) : new File(new Directory(root), ...path.split("/")));
const dirIn = (root: string, path: string) =>
  SAF ? new Directory(inside(root, path)) : path ? new Directory(new Directory(root), ...path.split("/")) : new Directory(root);

/** Lets the person choose a folder. Null when they back out. */
async function chooseFolder(): Promise<Directory | null> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch {
    return null;
  }
  if (SAF && !dir.uri.startsWith(`content://${DRIVES}/`)) throw new WrongPlace("not a folder on the phone or a drive");
  return dir;
}

// Folders already known to be there, so a big backup doesn't ask the drive about the same folder for every file.
const made = new Set<string>();

function folderIn(root: string, path: string): Directory {
  const dir = dirIn(root, path);
  const known = `${root}|${path}`;
  if (!path || made.has(known)) return dir;
  if (!dir.exists) {
    const cut = path.lastIndexOf("/");
    const name = path.slice(cut + 1);
    const created = folderIn(root, cut < 0 ? "" : path.slice(0, cut)).createDirectory(name);
    if (nameOf(created) !== name) {
      try {
        created.delete();
      } catch {}
      throw new Error(`the drive can't hold a folder called ${name}`);
    }
  }
  made.add(known);
  return dir;
}

/** A place for a file at a path inside a chosen folder, its folders made. On Android anything already there is cleared and an empty file made. */
function blank(root: string, path: string): File {
  const file = fileIn(root, path);
  if (!SAF) {
    const parent = file.parentDirectory;
    if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
    return file;
  }
  if (file.exists) file.delete();
  const cut = path.lastIndexOf("/");
  const name = path.slice(cut + 1);
  const created = folderIn(root, cut < 0 ? "" : path.slice(0, cut)).createFile(name, "application/octet-stream");
  if (nameOf(created) !== name) {
    try {
      created.delete();
    } catch {}
    throw new Error(`the drive can't hold a file called ${name}`);
  }
  return created;
}

// Android only writes into a chosen folder through an open file, so the data is passed across piece by piece and the size checked.
async function pump(from: File, to: File) {
  const reader = from.open(FileMode.ReadOnly);
  try {
    const writer = to.open(FileMode.WriteOnly);
    try {
      for (;;) {
        const chunk = await reader.readBytes(CHUNK);
        if (chunk.length === 0) break;
        await writer.writeBytes(chunk);
      }
    } finally {
      writer.close();
    }
  } finally {
    reader.close();
  }
  if (to.size !== from.size) throw new Error("the copy came out a different size");
}

/** Writes a file to a path inside a chosen folder, replacing what is there. */
async function put(from: File, root: string, path: string) {
  if (SAF) await pump(from, blank(root, path));
  else await from.copy(blank(root, path), { overwrite: true });
}

/**
 * Brings a small drive file into the app's working space and says how many bytes arrived. On Android it is read
 * through an open file, piece by piece: the system's own copy can hand back an empty file off a chosen folder
 * without saying so. Only when nothing arrives that way is the system's copy tried.
 */
async function bring(from: File, to: File): Promise<number> {
  if (!SAF) {
    await from.copy(to, { overwrite: true });
    return to.size ?? 0;
  }
  let got = 0;
  to.create({ overwrite: true });
  const reader = from.open(FileMode.ReadOnly);
  try {
    const writer = to.open(FileMode.WriteOnly);
    try {
      for (;;) {
        const chunk = await reader.readBytes(CHUNK);
        if (chunk.length === 0) break;
        await writer.writeBytes(chunk);
        got += chunk.length;
      }
    } finally {
      writer.close();
    }
  } finally {
    reader.close();
  }
  if (got > 0) return got;
  try {
    await from.copy(to, { overwrite: true });
  } catch {
    return 0;
  }
  return to.size ?? 0;
}

/** The first four bytes of a file, written out, for a message about a file that is not what it should be. */
function opening(file: File): string {
  try {
    const handle = file.open(FileMode.ReadOnly);
    try {
      const bytes = handle.readBytesSync(4);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ") || "nothing";
    } finally {
      handle.close();
    }
  } catch {
    return "unreadable";
  }
}

type Place = File | { root: string; path: string };
const land = (from: File, to: Place) => (to instanceof File ? from.copy(to, { overwrite: true }) : put(from, to.root, to.path));

/** The key that locks the backup. Made once, kept in the phone's secure storage. */
export async function encryptionKey(create = true): Promise<Key | null> {
  if (!Crypto || !SecureStore) return null;
  const saved = await SecureStore.getItemAsync(KEY_NAME);
  if (saved) return Crypto.AESEncryptionKey.import(saved, "hex");
  if (!create) return null;
  const key = await Crypto.AESEncryptionKey.generate(256);
  await SecureStore.setItemAsync(KEY_NAME, await key.encoded("hex"));
  return key;
}

/** Replaces this phone's key with one written down earlier. False when the text is not a whole key. */
export async function importKey(text: string): Promise<boolean> {
  if (!Crypto || !SecureStore) return false;
  const hex = text.replace(/[^0-9a-fA-F]/g, "").toLowerCase();
  if (hex.length !== 64) return false;
  await SecureStore.setItemAsync(KEY_NAME, hex);
  return true;
}

/** The key in groups of four, for writing down. */
export async function recoveryKey(): Promise<string | null> {
  const key = await encryptionKey();
  if (!key) return null;
  return (await key.encoded("hex")).toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
}

// The phone's own AES-256-GCM (CryptoKit on iPhone, javax.crypto on Android). The layout around it is in seal.ts.
const boxFor = (key: Key): Box => ({
  random: (n) => Crypto!.getRandomBytes(n),
  seal: async (plain, aad) => (await Crypto!.aesEncryptAsync(plain, key, { additionalData: aad })).combined(),
  open: async (sealed, aad) => Crypto!.aesDecryptAsync(Crypto!.AESSealedData.fromCombined(sealed), key, aad ? { additionalData: aad } : undefined),
});

async function seal(source: File, key: Key, about: About = {}, pad = false): Promise<File> {
  const out = new File(Paths.cache, `seal-${Date.now()}-${++tempCount}.tmp`);
  out.create({ overwrite: true });
  const reader = source.open(FileMode.ReadOnly);
  const writer = out.open(FileMode.WriteOnly);
  let done = false;
  try {
    await sealStream(reader, writer, boxFor(key), about, { size: source.size ?? undefined, pad });
    done = true;
  } finally {
    reader.close();
    writer.close();
    if (!done && out.exists) out.delete();
  }
  return out;
}

// Two reads or writes in the same instant must never share a working file: every one is numbered.
let tempCount = 0;

// A drive's list of files is read and written by one caller at a time. Replacing it clears the old one first,
// so a second write or a read arriving in the middle would find, or leave, an empty list.
const turns = new Map<string, Promise<unknown>>();
function inTurn<T>(uri: string, path: string, work: () => Promise<T>): Promise<T> {
  if (path !== RECORD) return work();
  const before = turns.get(uri) ?? Promise.resolve();
  const mine = before.then(work, work);
  turns.set(
    uri,
    mine.catch(() => {}),
  );
  return mine;
}

async function unseal(source: File, key: Key): Promise<File> {
  const out = new File(Paths.cache, `open-${Date.now()}-${++tempCount}.tmp`);
  out.create({ overwrite: true });
  const reader = source.open(FileMode.ReadOnly);
  const writer = out.open(FileMode.WriteOnly);
  let done = false;
  try {
    await unsealStream(reader, writer, boxFor(key));
    done = true;
  } finally {
    reader.close();
    writer.close();
    // A file that failed its check is never left half-opened.
    if (!done && out.exists) out.delete();
  }
  return out;
}

export type Copy = { driveUri: string; path: string; sealed: boolean; name: string };

/** Brings one backed-up file off the drive as a readable file at `dest`. */
async function fetchCopy(options: Copy, dest: Place) {
  const source = fileIn(options.driveUri, options.path);
  if (!options.sealed) {
    await land(source, dest);
    return;
  }
  const key = await encryptionKey(false);
  if (!key) throw new Error("no key");
  // Brought onto the phone first: reading piece by piece straight off an external drive is not dependable.
  const local = new File(Paths.cache, `fetch-${Date.now()}-${++tempCount}.tmp`);
  await source.copy(local, { overwrite: true });
  try {
    const opened = await unseal(local, key);
    try {
      await land(opened, dest);
    } finally {
      opened.delete();
    }
  } finally {
    local.delete();
  }
}

/** Writes a readable copy of a backed-up file into a folder the person chooses. */
export async function restore(options: Copy): Promise<"done" | "canceled"> {
  const folder = await chooseFolder();
  if (!folder) return "canceled";
  // Held only once the folder is chosen: one big file can take longer than the screen's timeout.
  await awake("restore", () => fetchCopy(options, { root: folder.uri, path: options.name.split("/").pop() ?? options.name }));
  return "done";
}

export type ManyResult = { saved: number; failed: number } | "canceled" | "denied";

/** Writes readable copies of many files into one chosen folder, keeping their folders. One bad file never stops the rest. */
export async function restoreMany(
  driveUri: string,
  items: readonly { path: string; diskPath: string; sealed: boolean; toPhotos?: boolean }[],
  onProgress: (done: number, name: string) => void,
): Promise<ManyResult> {
  if (items.some((i) => i.toPhotos)) {
    if (!MediaLibrary) return "denied";
    const permission = await MediaLibrary.requestPermissionsAsync(false, ["photo", "video"]);
    if (!permission.granted || permission.accessPrivileges === "limited") return "denied";
  }
  let folder: Directory | null = null;
  if (items.some((i) => !i.toPhotos)) {
    folder = await chooseFolder();
    if (!folder) return "canceled";
  }
  let saved = 0;
  let failed = 0;
  // Held only once the pickers are done, so a canceled pick never leaves the screen held on.
  keepScreenOn("restore", true);
  try {
    for (const [i, item] of items.entries()) {
      onProgress(i, item.path.split("/").pop() ?? item.path);
      try {
        const copy = { driveUri, path: item.diskPath, sealed: item.sealed, name: item.path };
        if (item.toPhotos) {
          // Made readable in the app first, handed to the photo library, then cleared away.
          const temp = new File(previewDir(), item.path.split("/").pop() ?? item.path);
          try {
            await fetchCopy(copy, temp);
            await MediaLibrary!.createAssetAsync(temp.uri);
          } finally {
            if (temp.exists) temp.delete();
          }
        } else {
          await fetchCopy(copy, { root: folder!.uri, path: item.path });
        }
        saved++;
      } catch {
        failed++;
        // An unplugged drive fails every file after it: stop instead of grinding through the rest.
        if (!driveReachable(driveUri)) {
          failed += items.length - i - 1;
          break;
        }
      }
    }
  } finally {
    keepScreenOn("restore", false);
  }
  return { saved, failed };
}

// A file being looked at sits here, readable, only until the next one is opened or the app starts again.
function previewDir(): Directory {
  const dir = new Directory(Paths.cache, "preview");
  try {
    if (dir.exists) dir.delete();
  } catch {}
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Removes the readable copy left by the last file that was looked at. */
export function clearPreviews() {
  try {
    const dir = new Directory(Paths.cache, "preview");
    if (dir.exists) dir.delete();
  } catch {}
}

export type Shown = "shown" | "missing" | "unsupported";

async function show(file: File): Promise<Shown> {
  if (!file.exists) return "missing";
  if (!(await File.canPreview(file))) return "unsupported";
  await File.preview(file);
  return "shown";
}

/** Opens a backed-up file, or one of its older copies, in the phone's own viewer without saving it anywhere. */
export async function previewCopy(options: Copy): Promise<Shown> {
  const dest = new File(previewDir(), options.name.split("/").pop() ?? options.name);
  await awake("open", () => fetchCopy(options, dest));
  return show(dest);
}

/** Opens the phone's own copy of a file. */
export async function previewLocal(file: { name: string; path?: string; uri: string; assetId?: string; ref?: string }): Promise<Shown> {
  // On Android a file left in its own folder is an address the viewer can't open, so it is made readable for the moment.
  if (!file.assetId && !(SAF && file.ref)) return show(new File(localUri(file)));
  const dest = new File(previewDir(), file.name.split("/").pop() ?? file.name);
  await awake("open", async () => (await source(localUri(file))).copy(dest, { overwrite: true }));
  return show(dest);
}

const ImagePicker: typeof ImagePickerModule | null = requireOptionalNativeModule("ExponentImagePicker")
  ? require("expo-image-picker")
  : null;

export type Picked = {
  name: string;
  path: string;
  sourceUri: string;
  size: number;
  hash: string;
  kind: "photo" | "file";
  assetId?: string;
  /** Where the original stays, for a file the app reads in place and never copies. */
  ref?: string;
  /** True when `sourceUri` is a throwaway copy the phone handed over: it is moved into the app, never copied a second time. */
  temp?: boolean;
};
/** A chosen folder: its files, and where the folder itself is, so the app can tell when it has to be chosen again. */
export type FolderPick = { items: Picked[]; source?: { name: string; uri: string } };

/** False where the phone's photo library cannot be opened yet. */
export const photosAvailable = ImagePicker !== null;
/** True where a folder on a plugged-in drive can be chosen. */
export const foldersAvailable = true;

function vaultDir(): Directory {
  const dir = new Directory(Paths.document, "vault");
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function vaultFile(path: string): File {
  const file = new File(vaultDir(), ...path.split("/"));
  const parent = file.parentDirectory;
  if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
  return file;
}

const isPhoto = (name: string) => /\.(jpe?g|png|heic|heif|gif|webp|tiff?|raw|dng|mov|mp4|m4v)$/i.test(name);

function plain(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

// A picked file is told apart by its size and when it was last changed. Its data is not read here: reading every
// file of a big folder the moment it is chosen is what closed the app. The data is only read when it is backed up.
function describe(file: File, path: string): Picked {
  const name = path.split("/").pop() ?? path;
  const size = file.size ?? 0;
  let at = 0;
  try {
    at = file.modificationTime ?? 0;
  } catch {}
  return { name, path, sourceUri: file.uri, size, hash: `${size}-${at}`, kind: isPhoto(name) ? "photo" : "file" };
}

/** Fingerprint of a file's data, worked out off the screen's thread so a big file never freezes the app. */
async function dataPrint(file: File): Promise<string | null> {
  const digest = (file as unknown as { digest?: (algorithm: string) => Promise<string> }).digest;
  if (typeof digest === "function") {
    try {
      return await digest.call(file, "MD5");
    } catch {}
  }
  return file.info({ md5: true }).md5 ?? null;
}

const breathe = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * The screen is held on from the moment the picker opens until the files are handed over: the phone may copy a big
 * file while the picker closes, and a phone that locks then loses the pick. Backing out lets go at once.
 */
export const pickFiles = (): Promise<Picked[]> => awake("pick", chooseFiles);

async function chooseFiles(): Promise<Picked[]> {
  const picked = await File.pickFileAsync({ multipleFiles: true });
  if (picked.canceled) return [];
  // The iPhone hands a single picked file over as a copy of its own making; that one copy is moved into the app.
  if (!SAF) return picked.result.map((f) => ({ ...describe(f, plain(f.name)), temp: true }));
  // A file in the phone's storage or on a card stays where it is: its address carries its name and Android keeps the way in.
  const inPlace = picked.result.filter((f) => f.uri.startsWith(`content://${DRIVES}/`) && !!nameOf(f));
  const others = picked.result.filter((f) => !inPlace.includes(f));
  const kept = inPlace.map((f) => ({ ...describe(f, nameOf(f)), ref: f.uri }));
  if (others.length === 0) return kept;
  // Anywhere else Android hands over an address without the file's name. Copying the file into an empty folder of its own brings the name along.
  const stage = new Directory(Paths.cache, "picked");
  try {
    if (stage.exists) stage.delete();
  } catch {}
  stage.create({ intermediates: true, idempotent: true });
  const out: Picked[] = [...kept];
  await awake("add", async () => {
    for (const [i, file] of others.entries()) {
      const slot = new Directory(stage, String(i));
      slot.create({ idempotent: true });
      await file.copy(slot);
      const copy = slot.list()[0];
      if (copy instanceof File) out.push({ ...describe(copy, plain(copy.name)), temp: true });
    }
  });
  return out;
}

/**
 * A whole folder, with everything inside it; the folders are kept as they are. Nothing is copied or read: each file
 * stays where it is and the app remembers where that is.
 */
/** `found` hears how many files have been listed so far, from the moment the folder is chosen, so the screen can say it is working. */
export async function pickFolder(found?: (count: number) => void): Promise<FolderPick> {
  const root = await chooseFolder();
  if (!root) return { items: [] };
  found?.(0);
  // Held from the moment the folder is chosen: listing a big folder can outlast the screen's timeout.
  return awake("add", async () => {
    // Long enough for the screen to come back from the picker and draw that it is working, before the folder is read.
    await breathe(80);
    return listFolder(root, nameOf(root) || "Folder", found);
  });
}

async function listFolder(root: Directory, top: string, found?: (count: number) => void): Promise<FolderPick> {
  const items: Picked[] = [];
  // The screen gets a turn by the clock, not by the count: on a slow drive or card a hundred files can take seconds,
  // and one folder of folders can take as long without a single file being counted.
  let turn = Date.now();
  const yielded = async () => {
    if (Date.now() - turn < 120) return;
    found?.(items.length);
    await breathe(16);
    turn = Date.now();
  };
  const walk = async (dir: Directory, prefix: string) => {
    await yielded();
    for (const item of dir.list()) {
      const name = nameOf(item);
      if (name.startsWith(".")) continue;
      if (item instanceof Directory) await walk(item, `${prefix}/${name}`);
      else {
        items.push({ ...describe(item, `${prefix}/${name}`), ref: item.uri });
        await yielded();
      }
    }
  };
  await walk(root, top);
  found?.(items.length);
  reach.clear();
  return { items, source: { name: top, uri: root.uri } };
}

/** A chosen photo that is in the phone's library is read from there, like the whole-library backup. Null when it can't be. */
async function libraryPhoto(id: string): Promise<Picked | null> {
  if (!MediaLibrary) return null;
  try {
    const permission = await MediaLibrary.getPermissionsAsync(false, ["photo", "video"]);
    if (!permission.granted) return null;
    const asset = await MediaLibrary.getAssetInfoAsync(id);
    if (!asset?.id || !asset.filename) return null;
    return { name: asset.filename, path: `Photos/${asset.filename}`, sourceUri: asset.uri, size: 0, hash: `${asset.id}:${asset.modificationTime}`, kind: "photo", assetId: asset.id };
  } catch {
    return null;
  }
}

/** Held on like pickFiles: a long video can be copied as the picker closes, and each pick is then looked up in the library. */
export const pickPhotos = (): Promise<Picked[]> => awake("pick", choosePhotos);

async function choosePhotos(): Promise<Picked[]> {
  if (!ImagePicker) return [];
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: true,
    quality: 1,
  });
  if (picked.canceled) return [];
  const out: Picked[] = [];
  for (const [i, asset] of picked.assets.entries()) {
    const inLibrary = asset.assetId ? await libraryPhoto(asset.assetId) : null;
    if (inLibrary) {
      out.push(inLibrary);
      continue;
    }
    // Without access to the library the phone only hands over a copy; that one copy is moved into the app.
    const file = new File(asset.uri);
    out.push({ ...describe(file, `Photos/${asset.fileName ?? `Photo ${Date.now()}-${i}${file.extension || ".jpg"}`}`), temp: true });
  }
  return out;
}

/** Brings a backed-up file off the drive, readable, ready to be added to the app again. Clear it away with clearPreviews once added. */
export async function fetchForApp(copy: Copy, path: string): Promise<Picked> {
  const temp = new File(previewDir(), path.split("/").pop() ?? path);
  await fetchCopy(copy, temp);
  return { ...describe(temp, path), temp: true };
}

/** Asks, once, whether the app may add photos and videos to the phone's photo library. */
export async function libraryWritable(): Promise<boolean> {
  if (!MediaLibrary) return false;
  try {
    const permission = await MediaLibrary.requestPermissionsAsync(false, ["photo", "video"]);
    return permission.granted && permission.accessPrivileges !== "limited";
  } catch {
    return false;
  }
}

/** Lets the person choose the folder that files brought back off a drive go into. Null when they back out. */
export async function pickSaveFolder(): Promise<string | null> {
  const dir = await chooseFolder();
  reach.clear();
  return dir ? dir.uri : null;
}

/** The address of a folder inside a chosen folder. */
export const folderInside = (root: string, path: string) => dirIn(root, path).uri;

/**
 * Brings a backed-up file back as a file of its own at `inner` inside a chosen folder, where the app then reads it in
 * place. A file already there is never replaced: one of the same size is taken to be this file, any other is an error.
 */
export async function fetchIntoFolder(copy: Copy, root: string, inner: string, path: string, size: number): Promise<Picked> {
  const there = fileIn(root, inner);
  if (there.exists) {
    if (there.size !== size) throw new Error("another file is already there");
  } else await fetchCopy(copy, { root, path: inner });
  const file = fileIn(root, inner);
  return { ...describe(file, path), ref: file.uri };
}

/** Puts a backed-up photo or video back into the phone's photo library. Null when the library can't be written to. */
export async function fetchIntoLibrary(copy: Copy, path: string): Promise<Picked | null> {
  if (!MediaLibrary) return null;
  const permission = await MediaLibrary.requestPermissionsAsync(false, ["photo", "video"]);
  if (!permission.granted || permission.accessPrivileges === "limited") return null;
  const temp = new File(previewDir(), path.split("/").pop() ?? path);
  try {
    await fetchCopy(copy, temp);
    const asset = await MediaLibrary.createAssetAsync(temp.uri);
    return { name: path.split("/").pop() ?? path, path, sourceUri: asset.uri, size: 0, hash: `${asset.id}:${asset.modificationTime}`, kind: "photo", assetId: asset.id };
  } finally {
    if (temp.exists) temp.delete();
  }
}

export type LibraryScan = { status: "all" | "limited" | "denied" | "unavailable"; items: Picked[] };

/** Asks for the photo library and lists every photo and video in it. Nothing is copied: they are read when backed up. */
export async function scanLibrary(ask = true): Promise<LibraryScan> {
  if (!MediaLibrary) return { status: "unavailable", items: [] };
  const permission = ask
    ? await MediaLibrary.requestPermissionsAsync(false, ["photo", "video"])
    : await MediaLibrary.getPermissionsAsync(false, ["photo", "video"]);
  if (!permission.granted) return { status: "denied", items: [] };
  const items: Picked[] = [];
  const taken = new Set<string>();
  let after: string | undefined;
  for (;;) {
    // Oldest first, so a photo keeps its place on the drive when a newer one has the same name.
    const page = await MediaLibrary.getAssetsAsync({ first: 500, after, mediaType: ["photo", "video"], sortBy: [["creationTime", true]] });
    for (const asset of page.assets) {
      // Android lists every picture and video on the phone, the ones lying in Documents or Download included.
      if (Platform.OS === "android" && !inGallery(asset.uri)) continue;
      let path = `Photos/${asset.filename}`;
      if (taken.has(path.toLowerCase())) {
        const dot = asset.filename.lastIndexOf(".");
        const stem = dot > 0 ? asset.filename.slice(0, dot) : asset.filename;
        const ext = dot > 0 ? asset.filename.slice(dot) : "";
        path = `Photos/${stem} (${asset.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 8)})${ext}`;
      }
      taken.add(path.toLowerCase());
      items.push({
        name: path.slice(7),
        path,
        sourceUri: asset.uri,
        size: 0,
        hash: `${asset.id}:${asset.modificationTime}`,
        kind: "photo",
        assetId: asset.id,
      });
    }
    if (!page.hasNextPage || page.assets.length === 0) break;
    after = page.endCursor;
  }
  return { status: permission.accessPrivileges === "limited" ? "limited" : "all", items };
}

/**
 * Where the app reads a picked file from. Library photos and files in a chosen folder stay where they are and nothing
 * is copied. Only a file the phone handed over as a copy of its own, or one brought back off a drive, is kept inside the app.
 */
export async function keepLocal(picked: Picked): Promise<string> {
  if (picked.assetId) return picked.sourceUri;
  if (picked.ref) return picked.ref;
  const dest = vaultFile(picked.path);
  const from = new File(picked.sourceUri);
  if (picked.temp) {
    try {
      await from.move(dest, { overwrite: true });
      return dest.uri;
    } catch {}
  }
  await from.copy(dest, { overwrite: true });
  return dest.uri;
}

/** Where a backup reads the phone's copy from. The app's folder moves on an update, so files are found by path. */
export function localUri(file: { name: string; path?: string; uri: string; assetId?: string; ref?: string }): string {
  if (file.assetId) return `asset:${file.assetId}`;
  if (file.ref) return file.ref;
  return new File(vaultDir(), ...(file.path ?? file.name).split("/")).uri;
}

/** What a small picture of the file can be drawn from. */
export function thumbUri(file: { name: string; path?: string; uri: string; assetId?: string; ref?: string }): string {
  return file.assetId ? file.uri : localUri(file);
}

/** Deletes photos and videos from the phone's library. The phone asks first; an iPhone keeps them in Recently Deleted, Android removes them at once. False when refused. */
export async function deleteFromLibrary(ids: string[]): Promise<boolean> {
  if (!MediaLibrary) return false;
  try {
    return await MediaLibrary.deleteAssetsAsync(ids);
  } catch {
    return false;
  }
}

export function forgetLocal(path: string) {
  try {
    const file = new File(vaultDir(), ...path.split("/"));
    if (file.exists) file.delete();
  } catch {}
}

// A library photo is fetched (from iCloud when it has to be) the moment it is backed up.
const resolved = new Map<string, File>();
async function source(uri: string): Promise<File> {
  if (!uri.startsWith("asset:")) return new File(uri);
  const hit = resolved.get(uri);
  if (hit) return hit;
  const info = await MediaLibrary!.getAssetInfoAsync(uri.slice(6), { shouldDownloadFromNetwork: true });
  // Android gives a video no localUri, only the file's own address in `uri`; without it no video could be read.
  const local = info.localUri ?? (info.uri?.startsWith("file://") ? info.uri : undefined);
  if (!local) throw new Error("photo unavailable");
  const file = new File(local.split("#")[0]);
  resolved.clear();
  resolved.set(uri, file);
  return file;
}

/** Whether a folder files were added from can still be read. The iPhone forgets it when the app closes. */
export const folderReachable = (uri: string) => driveReachable(uri);

export async function pickDrive(): Promise<{ uri: string; name: string } | null> {
  const dir = await chooseFolder();
  if (!dir) return null;
  reach.clear();
  made.clear();
  // A whole drive chosen at its top has no folder name: its own id stands in.
  return { uri: dir.uri, name: nameOf(dir) || docId(dir.uri).replace(/:$/, "") || "DAS" };
}

// The iPhone only lets the app into a drive's folder until the app closes. After that the folder still looks present but
// nothing inside it can be read, so a drive counts as reachable only when its contents can really be listed.
// Android keeps the way in, so there the drive is found again by itself once it is plugged back in.
const reach = new Map<string, { at: number; ok: boolean }>();
export function driveReachable(uri: string, mark?: string): boolean {
  const slot = `${uri}\n${mark ?? ""}`;
  const hit = reach.get(slot);
  if (hit && Date.now() - hit.at < 2000) return hit.ok;
  let ok = false;
  try {
    const dir = new Directory(uri);
    if (dir.exists) {
      dir.list();
      ok = true;
    }
  } catch {}
  // Two drives can sit at one address: the iPhone names it after the volume and folder, and Android after the volume's
  // serial number, which two drives formatted alike can share. So the drive at it also has to be the one meant.
  if (ok && mark) {
    let text: string | null = null;
    try {
      const file = fileIn(uri, SETTINGS);
      if (file.exists) text = file.textSync();
    } catch {}
    ok = isDrive(mark, text);
  }
  reach.set(slot, { at: Date.now(), ok });
  return ok;
}

function walkDrive(dir: Directory, prefix: string, out: { path: string; size: number; at?: number }[] = []) {
  for (const item of dir.list()) {
    const name = nameOf(item);
    if (name.startsWith(".")) continue;
    if (item instanceof Directory) walkDrive(item, `${prefix}${name}/`, out);
    else out.push({ path: `${prefix}${name}`, size: item.size ?? 0, at: item.modificationTime ?? undefined });
  }
  return out;
}

export function openDrive(uri: string, key: Key | null): Drive {
  const root = dirIn(uri, "");
  const at = (path: string) => fileIn(uri, path);
  // One copy of the drive's record, encrypted (`sealedName`) or readable (`plainName`): the record itself or its spare.
  const readRecord = async (sealedName: string, plainName: string): Promise<string | null> => {
    const locked = at(sealedName);
    if (locked.exists) {
      const k = key ?? (await encryptionKey(false));
      if (!k) throw new KeyNeeded("this drive's list is encrypted and this phone has no key for it");
      const local = new File(Paths.cache, `record-${Date.now()}-${++tempCount}.tmp`);
      try {
        const got = await bring(locked, local);
        const said = locked.size ?? 0;
        // A list that is empty or came across short is a drive that could not be read, never a wrong key.
        if (got === 0) {
          if (said) throw new Error(`the drive's list did not come across (0 of ${said} bytes read)`);
          throw new RecordDamaged(`this drive's list of files (${sealedName}) is empty. Open the drive and tap Recheck the drive to rebuild it`);
        }
        if (said && got !== said) throw new Error(`the drive's list did not come across whole (${got} of ${said} bytes)`);
        // Only a first piece that will not open means another key: a cut-short or damaged list says so itself.
        const opened = await unseal(local, k).catch((error) => {
          if (error instanceof WrongKey) throw new KeyNeeded("this phone's key does not open this drive's list");
          const why = String((error as Error)?.message ?? error);
          // It came across whole and the key was not refused, so the list itself is cut short or changed.
          throw new RecordDamaged(`this drive's list of files is damaged: ${why} (${got} bytes, starting ${opening(local)}). Recheck the drive to rebuild it`);
        });
        try {
          return await opened.text();
        } finally {
          opened.delete();
        }
      } finally {
        if (local.exists) local.delete();
      }
    }
    const file = at(plainName);
    if (file.exists) return await file.text();
    // "Not there" must never be confused with "can't look": that would make every file seem new.
    root.list();
    return null;
  };
  const writeSealed = async (sealedName: string, plainName: string, text: string) => {
    const k = key ?? (await encryptionKey(false));
    if (!k) throw new Error("this drive's list is encrypted and this phone has no key for it");
    const temp = new File(Paths.cache, `record-${Date.now()}-${++tempCount}.txt`);
    temp.create({ overwrite: true });
    await temp.write(text);
    try {
      const lockedCopy = await seal(temp, k);
      try {
        // Nothing on the drive is touched for a list that did not seal properly.
        const whole = lockedCopy.size ?? 0;
        if (whole === 0) throw new Error("the list of files could not be encrypted");
        // Replacing the list clears the old one first, so a write that fails is tried once more rather than leaving it empty.
        // The size the phone reports can come from its memory, so the list is also read back off the drive and compared.
        const landed = async () => {
          await put(lockedCopy, uri, sealedName);
          const there = at(sealedName).size ?? 0;
          if (there !== whole) throw new Error(`the drive's list was written short (${there} of ${whole} bytes)`);
          const back = new File(Paths.cache, `record-${Date.now()}-${++tempCount}.back`);
          try {
            const got = await bring(at(sealedName), back);
            if (got !== whole) throw new Error(`the drive's list read back short (${got} of ${whole} bytes)`);
            const [wrote, read] = [await dataPrint(lockedCopy), await dataPrint(back)];
            if (wrote && read && wrote !== read) throw new Error("the drive's list read back different from what was written");
          } finally {
            if (back.exists) back.delete();
          }
        };
        await landed().catch(() => landed());
      } finally {
        lockedCopy.delete();
      }
    } finally {
      temp.delete();
    }
    // The readable record goes only once the encrypted one is safely written.
    const readable = at(plainName);
    if (readable.exists) readable.delete();
  };
  // Android leaves the old tail in place when a shorter text is written over a longer one, so there the file is made afresh.
  // Replacing a file clears the old one first, so what landed is checked and a failed write is tried once more.
  const writePlain = async (path: string, text: string) => {
    const write = async () => {
      const file = blank(uri, path);
      if (!SAF && !file.exists) file.create({ overwrite: true });
      await file.write(text);
      if (text.length > 0 && (at(path).size ?? 0) === 0) throw new Error(`${path} was written empty`);
      // Read back off the drive: what is there has to be what was written.
      if ((await at(path).text()) !== text) throw new Error(`${path} read back different from what was written`);
    };
    await write().catch(() => write());
  };
  // The two spare copies of the list as they are on the drive: whether each reads whole, and when it was written.
  const spareFile = (s: (typeof SPARES)[number]) => (at(s.sealed).exists ? at(s.sealed) : at(s.plain).exists ? at(s.plain) : null);
  const lookAtSpares = async (): Promise<(SpareCopy | null)[]> => {
    const out: (SpareCopy | null)[] = [];
    for (const s of SPARES) {
      const file = spareFile(s);
      if (!file) {
        out.push(null);
        continue;
      }
      let whole = false;
      try {
        const text = await readRecord(s.sealed, s.plain);
        whole = text !== null && isList(text);
      } catch {}
      out.push({ whole, at: file.modificationTime ?? 0 });
    }
    return out;
  };
  // The spare a save replaces: the same one while saves follow each other, so the other is never touched meanwhile.
  const spareToWrite = async () => SPARES[await spareSlot(uri, Date.now(), lookAtSpares)];
  // Reading falls back on whichever spare is whole, the one written last first.
  const readSpare = async (): Promise<string | null> => {
    const when = (s: (typeof SPARES)[number]) => {
      try {
        return spareFile(s)?.modificationTime ?? -1;
      } catch {
        return -1;
      }
    };
    for (const s of [...SPARES].sort((a, b) => when(b) - when(a))) {
      try {
        const text = await readRecord(s.sealed, s.plain);
        if (text !== null && isList(text)) return text;
      } catch {}
    }
    return null;
  };
  made.clear();
  return {
    canRead: async (uri) => {
      try {
        return (await source(uri)).exists;
      } catch {
        return false;
      }
    },
    exists: async (path) => at(path).exists,
    listVersions: async () => {
      const top = dirIn(uri, "_versions");
      return top.exists ? walkDrive(top, "_versions/") : [];
    },
    listAll: async () => walkDrive(root, "").filter((f) => !NOT_FILES.has(f.path)),
    aboutOf: async (path) => {
      const k = key ?? (await encryptionKey(false));
      if (!k) throw new WrongKey("this phone has no key");
      // An empty or cut-short copy throws its own error here, so it is never taken for a copy locked with another key.
      const handle = at(path).open(FileMode.ReadOnly);
      try {
        return await readAbout(handle, boxFor(k));
      } finally {
        handle.close();
      }
    },
    fingerprint: async (uri) => {
      try {
        return await dataPrint(await source(uri));
      } catch {
        return null;
      }
    },
    contentOf: async (path, sealed) => {
      if (!sealed) return dataPrint(at(path));
      const temp = new File(Paths.cache, `check-${Date.now()}-${++tempCount}.tmp`);
      try {
        await fetchCopy({ driveUri: uri, path, sealed, name: path }, temp);
        return await dataPrint(temp);
      } finally {
        if (temp.exists) temp.delete();
      }
    },
    readText: (path) => inTurn(uri, path, async () => {
      if (path === RECORD) return readList(() => readRecord(SEALED_RECORD, RECORD), readSpare);
      const file = at(path);
      if (file.exists) return await file.text();
      // "Not there" must never be confused with "can't look": that would make every file seem new.
      root.list();
      return null;
    }),
    writeText: (path, text) => inTurn(uri, path, async () => {
      if (path !== RECORD) return writePlain(path, text);
      // Once the record is encrypted it stays so, in both copies.
      if (sealRecord || at(SEALED_RECORD).exists || SPARES.some((s) => at(s.sealed).exists)) {
        await writeList(
          () => writeSealed(SEALED_RECORD, RECORD, text),
          async () => {
            const spare = await spareToWrite();
            await writeSealed(spare.sealed, spare.plain, text);
          },
        );
      } else {
        await writeList(() => writePlain(RECORD, text), async () => writePlain((await spareToWrite()).plain, text));
      }
    }),
    copyIn: async (from, path, sealed, wrap) => {
      if (!sealed) {
        await put(await source(from), uri, path);
        return;
      }
      if (!key) throw new Error("no key");
      const locked = await seal(await source(from), key, wrap ? { path: wrap.path, at: wrap.at } : {}, !!wrap?.pad);
      try {
        await put(locked, uri, path);
      } finally {
        locked.delete();
      }
    },
    move: async (from, to) => {
      const file = at(from);
      if (!file.exists) return;
      if (!SAF) {
        await file.move(blank(uri, to), { overwrite: true });
        return;
      }
      // Android has no move between folders here: the copy is written and its size checked, then the original is removed.
      await pump(file, blank(uri, to));
      file.delete();
    },
    remove: async (path) => {
      const file = at(path);
      if (file.exists) file.delete();
    },
  };
}
