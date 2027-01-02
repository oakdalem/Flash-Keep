// Browser twin of device.ts: files come from the browser's picker and there is no plugged-in drive to choose.
import { styleOf } from "./format";

export const photosAvailable = true;
/** The browser's own way of writing times and dates. */
export const timeStyle = () => styleOf();
/** Quick view leaves the screen to the browser. */
export const keepScreenOn = (_reason: string, _on: boolean) => {};
export const awake = <T>(_reason: string, work: () => Promise<T>): Promise<T> => work();
export const foldersAvailable = false;
export const folderAccessKept = false;
export class WrongPlace extends Error {}
export class KeyNeeded extends Error {}
export const setRecordSealed = () => {};

async function fingerprint(file: File) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function choose(accept: string, kind: string | undefined, folder: boolean) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    if (accept) input.accept = accept;
    if (folder) input.webkitdirectory = true;
    input.onchange = async () => {
      const out = [];
      for (const file of Array.from(input.files ?? [])) {
        out.push({
          name: file.name,
          path: folder && file.webkitRelativePath ? file.webkitRelativePath : kind === "photo" ? `Photos/${file.name}` : file.name,
          sourceUri: URL.createObjectURL(file),
          size: file.size,
          hash: await fingerprint(file),
          kind: kind ?? (file.type.startsWith("image/") || file.type.startsWith("video/") ? "photo" : "file"),
        });
      }
      resolve(out);
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export const pickFiles = () => choose("", undefined, false);
export const pickPhotos = () => choose("image/*,video/*", "photo", false);
export const pickFolder = async (found?: (count: number) => void) => {
  const items = await choose("", undefined, true);
  if (Array.isArray(items) && items.length > 0) found?.(items.length);
  return { items };
};
export const folderReachable = () => false;
export const libraryAvailable = false;
export const scanLibrary = async () => ({ status: "unavailable", items: [] });
export const importKey = async (text: string) => {
  const hex = text.replace(/[^0-9a-fA-F]/g, "").toLowerCase();
  if (hex.length !== 64) return false;
  localStorage.setItem("flashkeep.key", hex);
  return true;
};
export const keepLocal = async (picked: { sourceUri: string }) => picked.sourceUri;
export const localUri = (file: { uri: string }) => file.uri;
export const thumbUri = (file: { uri: string }) => file.uri;
export const forgetLocal = () => {};
export const deleteFromLibrary = async () => true;
export const pickDrive = async () => null;
export const driveReachable = () => false;
export const openDrive = () => {
  throw new Error("No drive access here");
};

export const clipboardAvailable = true;
export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};
export const pastedText = async () => {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return "";
  }
};

export const encryptionAvailable = true;
export const encryptionKey = async () => "practice";
export const recoveryKey = async () => {
  let saved = localStorage.getItem("flashkeep.key");
  if (!saved) {
    saved = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("flashkeep.key", saved);
  }
  return saved.toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
};
export const restore = async () => "canceled";
export const restoreMany = async () => "canceled";
export const clearPreviews = () => {};
export const previewCopy = async () => "unsupported";
export const previewLocal = async (file: { uri: string; name: string }) => {
  if (!file.uri) return "missing";
  window.open(file.uri, "_blank");
  return "shown";
};

export const fetchForApp = async () => {
  throw new Error("No drive access here");
};
export const fetchIntoLibrary = async () => null;
export const libraryWritable = async () => false;
export const pickSaveFolder = async (): Promise<string | null> => null;
export const folderInside = (root: string, path: string) => `${root}/${path}`;
export const fetchIntoFolder = async (): Promise<never> => {
  throw new Error("No drive access here");
};
