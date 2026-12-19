// The phone's side of the job: picking files and photos, keeping the app's own copy, and writing to a folder on the DAS.
import { requireOptionalNativeModule } from "expo";
import type * as CryptoModule from "expo-crypto";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import type * as ImagePickerModule from "expo-image-picker";

import type * as MediaLibraryModule from "expo-media-library/legacy";
import type * as SecureStoreModule from "expo-secure-store";

import type { Drive } from "./sync";

const Crypto: typeof CryptoModule | null = requireOptionalNativeModule("ExpoCryptoAES") ? require("expo-crypto") : null;
const SecureStore: typeof SecureStoreModule | null = requireOptionalNativeModule("ExpoSecureStore")
  ? require("expo-secure-store")
  : null;

const MediaLibrary: typeof MediaLibraryModule | null = requireOptionalNativeModule("ExpoMediaLibrary")
  ? require("expo-media-library/legacy")
  : null;

/** False where the whole photo library cannot be read. */
export const libraryAvailable = MediaLibrary !== null;

/** False where this version of the app cannot encrypt yet. */
export const encryptionAvailable = Crypto !== null && SecureStore !== null;

export type Key = CryptoModule.AESEncryptionKey;

const KEY_NAME = "baykeep.key";
const MAGIC = [66, 75, 80, 49]; // "BKP1"
const CHUNK = 4 * 1024 * 1024;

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

// An encrypted file is "BKP1", then pieces of [4-byte length][nonce + data + tag], so big videos never sit in memory whole.
async function seal(source: File, key: Key): Promise<File> {
  const out = new File(Paths.cache, `seal-${Date.now()}.tmp`);
  out.create({ overwrite: true });
  const reader = source.open(FileMode.ReadOnly);
  const writer = out.open(FileMode.WriteOnly);
  try {
    await writer.writeBytes(new Uint8Array(MAGIC));
    for (;;) {
      const chunk = await reader.readBytes(CHUNK);
      if (chunk.length === 0) break;
      const sealed = await (await Crypto!.aesEncryptAsync(chunk, key)).combined();
      const n = sealed.length;
      await writer.writeBytes(new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]));
      await writer.writeBytes(sealed);
    }
  } finally {
    reader.close();
    writer.close();
  }
  return out;
}

async function unseal(source: File, key: Key): Promise<File> {
  const out = new File(Paths.cache, `open-${Date.now()}.tmp`);
  out.create({ overwrite: true });
  const reader = source.open(FileMode.ReadOnly);
  const writer = out.open(FileMode.WriteOnly);
  try {
    const magic = await reader.readBytes(4);
    if (magic.length !== 4 || MAGIC.some((b, i) => magic[i] !== b)) throw new Error("not a Baykeep file");
    for (;;) {
      const head = await reader.readBytes(4);
      if (head.length < 4) break;
      const n = ((head[0] << 24) | (head[1] << 16) | (head[2] << 8) | head[3]) >>> 0;
      const sealed = Crypto!.AESSealedData.fromCombined(await reader.readBytes(n));
      await writer.writeBytes(await Crypto!.aesDecryptAsync(sealed, key));
    }
  } finally {
    reader.close();
    writer.close();
  }
  return out;
}

export type Copy = { driveUri: string; path: string; sealed: boolean; name: string };

/** Brings one backed-up file off the drive as a readable file at `dest`. */
async function fetchCopy(options: Copy, dest: File) {
  const source = new File(new Directory(options.driveUri), ...options.path.split("/"));
  if (!options.sealed) {
    await source.copy(dest, { overwrite: true });
    return;
  }
  const key = await encryptionKey(false);
  if (!key) throw new Error("no key");
  // Brought onto the phone first: reading piece by piece straight off an external drive is not dependable.
  const local = new File(Paths.cache, `fetch-${Date.now()}.tmp`);
  await source.copy(local, { overwrite: true });
  try {
    const opened = await unseal(local, key);
    try {
      await opened.copy(dest, { overwrite: true });
    } finally {
      opened.delete();
    }
  } finally {
    local.delete();
  }
}

/** Writes a readable copy of a backed-up file into a folder the person chooses. */
export async function restore(options: Copy): Promise<"done" | "canceled"> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch {
    return "canceled";
  }
  await fetchCopy(options, new File(folder, options.name.split("/").pop() ?? options.name));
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
    try {
      folder = await Directory.pickDirectoryAsync();
    } catch {
      return "canceled";
    }
  }
  let saved = 0;
  let failed = 0;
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
        const dest = new File(folder!, ...item.path.split("/"));
        const parent = dest.parentDirectory;
        if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
        await fetchCopy(copy, dest);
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
  await fetchCopy(options, dest);
  return show(dest);
}

/** Opens the phone's own copy of a file. */
export async function previewLocal(file: { name: string; path?: string; uri: string; assetId?: string }): Promise<Shown> {
  if (!file.assetId) return show(new File(localUri(file)));
  const dest = new File(previewDir(), file.name.split("/").pop() ?? file.name);
  await (await source(localUri(file))).copy(dest, { overwrite: true });
  return show(dest);
}

const ImagePicker: typeof ImagePickerModule | null = requireOptionalNativeModule("ExponentImagePicker")
  ? require("expo-image-picker")
  : null;

export type Picked = { name: string; path: string; sourceUri: string; size: number; hash: string; kind: "photo" | "file"; assetId?: string };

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

function describe(file: File, path: string): Picked {
  const info = file.info({ md5: true });
  const name = path.split("/").pop() ?? path;
  return {
    name,
    path,
    sourceUri: file.uri,
    size: info.size ?? 0,
    hash: info.md5 ?? `${info.size}-${info.modificationTime}`,
    kind: isPhoto(name) ? "photo" : "file",
  };
}

export async function pickFiles(): Promise<Picked[]> {
  const picked = await File.pickFileAsync({ multipleFiles: true });
  if (picked.canceled) return [];
  return picked.result.map((f) => describe(f, plain(f.name)));
}

/** A whole folder, with everything inside it; the folders are kept as they are. */
export async function pickFolder(): Promise<Picked[]> {
  let root: Directory;
  try {
    root = await Directory.pickDirectoryAsync();
  } catch {
    return [];
  }
  const out: Picked[] = [];
  const walk = (dir: Directory, prefix: string) => {
    for (const item of dir.list()) {
      const name = plain(item.name);
      if (name.startsWith(".")) continue;
      if (item instanceof Directory) walk(item, `${prefix}/${name}`);
      else out.push(describe(item, `${prefix}/${name}`));
    }
  };
  walk(root, plain(root.name) || "Folder");
  return out;
}

export async function pickPhotos(): Promise<Picked[]> {
  if (!ImagePicker) return [];
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: true,
    quality: 1,
  });
  if (picked.canceled) return [];
  return picked.assets.map((asset, i) => {
    const file = new File(asset.uri);
    return describe(file, `Photos/${asset.fileName ?? `Photo ${Date.now()}-${i}${file.extension || ".jpg"}`}`);
  });
}

/** Brings a backed-up file off the drive, readable, ready to be added to the app again. Clear it away with clearPreviews once added. */
export async function fetchForApp(copy: Copy, path: string): Promise<Picked> {
  const temp = new File(previewDir(), path.split("/").pop() ?? path);
  await fetchCopy(copy, temp);
  return describe(temp, path);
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

/** Copies a picked file into the app, replacing an earlier copy. Library photos stay where they are. */
export async function keepLocal(picked: Picked): Promise<string> {
  if (picked.assetId) return picked.sourceUri;
  const dest = vaultFile(picked.path);
  await new File(picked.sourceUri).copy(dest, { overwrite: true });
  return dest.uri;
}

/** Where a backup reads the phone's copy from. The app's folder moves on an update, so files are found by path. */
export function localUri(file: { name: string; path?: string; uri: string; assetId?: string }): string {
  if (file.assetId) return `asset:${file.assetId}`;
  return new File(vaultDir(), ...(file.path ?? file.name).split("/")).uri;
}

/** What a small picture of the file can be drawn from. */
export function thumbUri(file: { name: string; path?: string; uri: string; assetId?: string }): string {
  return file.assetId ? file.uri : localUri(file);
}

/** Deletes photos and videos from the phone's library. The iPhone asks first and keeps them in Recently Deleted. False when refused. */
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
  if (!info.localUri) throw new Error("photo unavailable");
  const file = new File(info.localUri.split("#")[0]);
  resolved.clear();
  resolved.set(uri, file);
  return file;
}

export async function pickDrive(): Promise<{ uri: string; name: string } | null> {
  try {
    const dir = await Directory.pickDirectoryAsync();
    reach.delete(dir.uri);
    return { uri: dir.uri, name: decodeURIComponent(dir.name || "DAS") };
  } catch {
    return null;
  }
}

// The iPhone only lets the app into a drive's folder until the app closes. After that the folder still looks present but
// nothing inside it can be read, so a drive counts as reachable only when its contents can really be listed.
const reach = new Map<string, { at: number; ok: boolean }>();
export function driveReachable(uri: string): boolean {
  const hit = reach.get(uri);
  if (hit && Date.now() - hit.at < 2000) return hit.ok;
  let ok = false;
  try {
    const dir = new Directory(uri);
    if (dir.exists) {
      dir.list();
      ok = true;
    }
  } catch {}
  reach.set(uri, { at: Date.now(), ok });
  return ok;
}

function walkDrive(dir: Directory, prefix: string, out: { path: string; size: number; at?: number }[] = []) {
  for (const item of dir.list()) {
    const name = plain(item.name);
    if (name.startsWith(".")) continue;
    if (item instanceof Directory) walkDrive(item, `${prefix}${name}/`, out);
    else out.push({ path: `${prefix}${name}`, size: item.size ?? 0, at: item.modificationTime ?? undefined });
  }
  return out;
}

export function openDrive(uri: string, key: Key | null): Drive {
  const root = new Directory(uri);
  const at = (path: string) => new File(root, ...path.split("/"));
  const ready = (file: File) => {
    const parent = file.parentDirectory;
    if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
    return file;
  };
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
      const top = new Directory(root, "_versions");
      return top.exists ? walkDrive(top, "_versions/") : [];
    },
    listAll: async () => walkDrive(root, "").filter((f) => f.path !== "_baykeep.json"),
    fingerprint: async (uri) => {
      try {
        return (await source(uri)).info({ md5: true }).md5 ?? null;
      } catch {
        return null;
      }
    },
    contentOf: async (path, sealed) => {
      if (!sealed) return at(path).info({ md5: true }).md5 ?? null;
      const temp = new File(Paths.cache, `check-${Date.now()}.tmp`);
      try {
        await fetchCopy({ driveUri: root.uri, path, sealed, name: path }, temp);
        return temp.info({ md5: true }).md5 ?? null;
      } finally {
        if (temp.exists) temp.delete();
      }
    },
    readText: async (path) => {
      const file = at(path);
      if (file.exists) return await file.text();
      // "Not there" must never be confused with "can't look": that would make every file seem new.
      root.list();
      return null;
    },
    writeText: async (path, text) => {
      const file = ready(at(path));
      if (!file.exists) file.create({ overwrite: true });
      await file.write(text);
    },
    copyIn: async (from, path, sealed) => {
      if (!sealed) {
        await (await source(from)).copy(ready(at(path)), { overwrite: true });
        return;
      }
      if (!key) throw new Error("no key");
      const locked = await seal(await source(from), key);
      try {
        await locked.copy(ready(at(path)), { overwrite: true });
      } finally {
        locked.delete();
      }
    },
    move: async (from, to) => {
      const file = at(from);
      if (file.exists) await file.move(ready(at(to)), { overwrite: true });
    },
    remove: async (path) => {
      const file = at(path);
      if (file.exists) file.delete();
    },
  };
}
