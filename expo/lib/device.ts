// The phone's side of the job: picking files and photos, keeping the app's own copy, and writing to a folder on the DAS.
import { requireOptionalNativeModule } from "expo";
import type * as CryptoModule from "expo-crypto";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import type * as ImagePickerModule from "expo-image-picker";

import type * as SecureStoreModule from "expo-secure-store";

import type { Drive } from "./sync";

const Crypto: typeof CryptoModule | null = requireOptionalNativeModule("ExpoCryptoAES") ? require("expo-crypto") : null;
const SecureStore: typeof SecureStoreModule | null = requireOptionalNativeModule("ExpoSecureStore")
  ? require("expo-secure-store")
  : null;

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

/** Writes a readable copy of a backed-up file into a folder the person chooses. */
export async function restore(options: { driveUri: string; path: string; sealed: boolean; name: string }): Promise<"done" | "canceled"> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch {
    return "canceled";
  }
  const source = new File(new Directory(options.driveUri), ...options.path.split("/"));
  const dest = new File(folder, options.name);
  if (!options.sealed) {
    await source.copy(dest, { overwrite: true });
    return "done";
  }
  const key = await encryptionKey(false);
  if (!key) throw new Error("no key");
  // Brought onto the phone first: reading piece by piece straight off an external drive is not dependable.
  const local = new File(Paths.cache, `fetch-${Date.now()}.tmp`);
  await source.copy(local, { overwrite: true });
  const opened = await unseal(local, key);
  try {
    await opened.copy(dest, { overwrite: true });
  } finally {
    local.delete();
    opened.delete();
  }
  return "done";
}

const ImagePicker: typeof ImagePickerModule | null = requireOptionalNativeModule("ExponentImagePicker")
  ? require("expo-image-picker")
  : null;

export type Picked = { name: string; sourceUri: string; size: number; hash: string; kind: "photo" | "file" };

/** False where the phone's photo library cannot be opened yet. */
export const photosAvailable = ImagePicker !== null;
/** True where a folder on a plugged-in drive can be chosen. */
export const foldersAvailable = true;

function vaultDir(): Directory {
  const dir = new Directory(Paths.document, "vault");
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function describe(file: File, name: string, kind: Picked["kind"]): Picked {
  const info = file.info({ md5: true });
  return { name, sourceUri: file.uri, size: info.size ?? 0, hash: info.md5 ?? `${info.size}-${info.modificationTime}`, kind };
}

const isPhoto = (name: string) => /\.(jpe?g|png|heic|heif|gif|webp|tiff?|raw|dng|mov|mp4|m4v)$/i.test(name);

export async function pickFiles(): Promise<Picked[]> {
  const picked = await File.pickFileAsync({ multipleFiles: true });
  if (picked.canceled) return [];
  return picked.result.map((f) => describe(f, f.name, isPhoto(f.name) ? "photo" : "file"));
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
    return describe(file, asset.fileName ?? `Photo ${Date.now()}-${i}${file.extension || ".jpg"}`, "photo");
  });
}

/** Copies a picked file into the app, replacing an earlier copy of the same name. */
export async function keepLocal(picked: Picked): Promise<string> {
  const dest = new File(vaultDir(), picked.name);
  await new File(picked.sourceUri).copy(dest, { overwrite: true });
  return dest.uri;
}

/** The app's folder moves when the app is updated, so the phone's copy is always found by name. */
export function localUri(name: string, _storedUri: string): string {
  return new File(vaultDir(), name).uri;
}

export function forgetLocal(name: string) {
  try {
    const file = new File(vaultDir(), name);
    if (file.exists) file.delete();
  } catch {}
}

export async function pickDrive(): Promise<{ uri: string; name: string } | null> {
  try {
    const dir = await Directory.pickDirectoryAsync();
    return { uri: dir.uri, name: decodeURIComponent(dir.name || "DAS") };
  } catch {
    return null;
  }
}

export function driveReachable(uri: string): boolean {
  try {
    return new Directory(uri).exists;
  } catch {
    return false;
  }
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
    readText: async (path) => {
      const file = at(path);
      return file.exists ? await file.text() : null;
    },
    writeText: async (path, text) => {
      const file = ready(at(path));
      if (!file.exists) file.create({ overwrite: true });
      await file.write(text);
    },
    copyIn: async (source, path, sealed) => {
      if (!sealed) {
        await new File(source).copy(ready(at(path)), { overwrite: true });
        return;
      }
      if (!key) throw new Error("no key");
      const locked = await seal(new File(source), key);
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
