import AsyncStorage from "@react-native-async-storage/async-storage";
import { adopt, driveCode, markOf, parseSettings, relinkDoubt, settingLines, settle, SETTINGS_PATH, withMark, type DriveSettings, type SettingName } from "./drive-settings";
import { useSyncExternalStore } from "react";

import * as device from "./device";
import { setToastHold } from "./toast-hold";
import {
  recheck,
  onDriveOnly,
  deletedElsewhere as trashedButHeld,
  aboutsFor,
  adoptVersions,
  hidesAny,
  TRASH_CHOICES,
  TRASH_DAYS,
  type Hide,
  goneFromPhone, rejoining, addedFolders, dueForTrash, besidePath,
  purgeTrash,
  putBack,
  homeFor,
  driveNickname,
  newestCopy,
  isPlain,
  plainRules,
  DEFAULT_KEEP,
  keepOf,
  MANIFEST_PATH,
  baseName,
  filePath,
  memoryDrive,
  parseManifest,
  pickTarget,
  planFile,
  syncToDrive,
  type Drive,
  type Manifest,
  type Step,
  type VaultFile,
  trimLog,
  mergeLog,
} from "./sync";

export type DriveLink = {
  id: string;
  name: string;
  /** folder: a real folder on the DAS. practice: a stand-in where nothing is written. */
  kind: "folder" | "practice";
  /** What the folder is called on the drive itself, when the app shows a shorter name for it. */
  folder?: string;
  uri: string;
  /** The name the drive carries in its settings file, which tells it from another drive at the same address. */
  mark?: string;
  manifest: Manifest;
  lastSyncAt?: number;
};

export type Run = { purged?: number; relocated?: number; asked?: number; at: number; written: number; updated: number; skipped: number; trashed?: number; failed?: "drive" | "encryption"; missing?: number; drive?: string; driveId?: string; stoppedAt?: string; reason?: string; stopped?: boolean };

export type State = {
  files: VaultFile[];
  drives: DriveLink[];
  log: Run[];
  keep: number;
  /** Copies on the drives are locked with the phone's key. */
  encrypt: boolean;
  /** Files and folders left readable on the drives while encryption is on. */
  plain?: string[];
  /** The drive the next backup goes to; one drive at a time. */
  selected?: string;
  /** True once the whole photo library has been added, so new photos are picked up on opening. */
  library?: boolean;
  /** Library photos the person took out of the app, so opening the app does not bring them back. */
  skipAssets?: string[];
  /** Files deleted on this phone, by path, with when. Each drive moves its copy to the trash at its next backup. */
  deleted?: Record<string, number>;
  /** Files this phone keeps although a drive holds them in its trash: a backup takes them back out. Any other waits for a choice. */
  kept?: string[];
  /** Seconds a message stays on screen; 0 keeps it until dismissed. 30 when not set. */
  toastSeconds?: number;
  /** What is kept out of sight on the drives for encrypted files: their names, sizes, dates. Nothing when not set. */
  hide?: Hide;
  /** Days a deleted file stays in a drive's trash: 30, 60 or 90. 90 when not set. */
  trashDays?: number;
  /** True when a backup deletes for good what has been in the drive's trash that long; otherwise only the person does. */
  trashAuto?: boolean;
  sync: { name: string; done: number; total: number; checking?: boolean; stopping?: boolean } | null;
  lastRun: Run | null;
  /** The name of a drive just chosen while the app reads what is already on it; never saved. */
  reading?: string | null;
  /** Folders files were added from, by name, with where each is: the files stay there and are read in place. */
  sources?: Record<string, string>;
  /** Paths that left the list because their file had gone from its folder, not because someone deleted them here. */
  vanished?: string[];
  /** Added folders the person told the app to stop following: their files stay listed and backed up as they are, and the folder is not looked at again. */
  paused?: string[];
  /** Followed folders that couldn't be read, or read as empty, at the last look; never saved. */
  unread?: string[];
};

const KEY = "flashkeep/v1";
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

let state: State = {
  files: [],
  drives: [],
  log: [],
  keep: DEFAULT_KEEP,
  encrypt: true,
  sync: null,
  lastRun: null,
};

const listeners = new Set<() => void>();
let hydrated = false;
let saving: ReturnType<typeof setTimeout> | undefined;

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  // Progress ticks are not worth saving, and a big library is not written out on every one of them.
  if (!hydrated || Object.keys(patch).every((k) => k === "sync" || k === "reading" || k === "unread")) return;
  clearTimeout(saving);
  saving = setTimeout(() => {
    const { sync: _sync, lastRun: _lastRun, reading: _reading, unread: _unread, ...saved } = state;
    AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => {});
  }, 300);
}

AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (raw) state = { ...state, ...JSON.parse(raw), sync: null, lastRun: null, reading: null };
    setToastHold(state.toastSeconds);
    device.setRecordSealed(state.encrypt && hidesAny(state.hide));
    // Drives added before nicknames existed: a long id as a name becomes "Drive 1", and the id is kept as the folder's name.
    const names: string[] = [];
    state.drives = state.drives.map((d) => {
      const name = d.kind === "folder" && !d.folder ? driveNickname(d.name, [...names, ...state.drives.map((o) => o.name)]) : d.name;
      names.push(name);
      return name === d.name ? d : { ...d, name, folder: d.name };
    });
  })
  .catch(() => {})
  .finally(() => {
    hydrated = true;
    listeners.forEach((l) => l());
    // Only now is it known what the phone follows: the look at the photo library and the added folders on opening
    // the app starts here, not when the first screen appears, which comes before the saved list is read.
    setTimeout(() => {
      refreshLibrary();
      void refreshFolders();
    }, 0);
  });

/** The state right now, for code that is not a screen. */
export const getState = (): State => state;

export function useStore(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export function driveOnline(d: DriveLink): boolean {
  if (d.kind === "practice") return true;
  // Two drives saved at one address before drives carried a name: neither can be told apart until it is chosen again.
  if (!d.mark && state.drives.some((o) => o.id !== d.id && o.kind === "folder" && o.uri === d.uri)) return false;
  return device.driveReachable(d.uri, d.mark);
}

/** The one drive the next backup goes to. */
export function targetDrive(s: Pick<State, "drives" | "selected">): DriveLink | null {
  return pickTarget(s.drives, s.selected, driveOnline);
}

export function selectDrive(id: string) {
  set({ selected: id });
}

type Sealing = Pick<State, "encrypt" | "plain"> & { kept?: string[] };

/** Whether this file's copy on a drive is encrypted: encryption is on and the file was not left out. */
export function sealedOf(s: Sealing, file: Pick<VaultFile, "name" | "path">): boolean {
  return s.encrypt && !isPlain(filePath(file), s.plain ?? []);
}

export function stepOn(file: VaultFile, drive: DriveLink, s: Sealing): Step {
  // Deleted from another phone and not decided yet: the backup leaves it alone.
  if (drive.manifest[filePath(file)]?.trashedAt && !(s.kept ?? []).includes(filePath(file))) return "same";
  return planFile(drive.manifest[filePath(file)], { hash: file.hash, sealed: sealedOf(s, file) });
}

/** Leaves the files at these paths readable on the drives, or encrypts them again. Returns a way to undo it. */
export function setPlain(paths: readonly string[], plain: boolean): () => void {
  const before = state.plain ?? [];
  set({ plain: plainRules(before, state.files.map(filePath), paths, plain) });
  return () => set({ plain: before });
}

export function dropPlainRule(rule: string) {
  set({ plain: (state.plain ?? []).filter((r) => r !== rule) });
}

/** How many files a drive still needs. */
export function behind(s: Pick<State, "files" | "encrypt" | "plain">, drive: DriveLink): number {
  let n = 0;
  for (const f of s.files) if (stepOn(f, drive, s) !== "same") n++;
  return n;
}

/** Files this phone still holds that another phone deleted: they sit in the drive's trash until the person chooses here. */
export function deletedElsewhere(s: Pick<State, "files" | "kept">, drive: DriveLink): string[] {
  return trashedButHeld(drive.manifest, new Set(s.files.map(filePath)), new Set(s.kept ?? []));
}

/** How many files deleted on this phone still have to go into a drive's trash. */
export function trashWaiting(s: Pick<State, "files" | "deleted">, drive: DriveLink): number {
  const deleted = Object.entries(s.deleted ?? {});
  if (deleted.length === 0) return 0;
  const held = new Set(s.files.map(filePath));
  let n = 0;
  for (const [path, at] of deleted) if (!held.has(path) && dueForTrash(drive.manifest[path], at)) n++;
  return n;
}


// One at a time: each run starts from the list as it is and waits for files in between, so two runs side by side
// (the look on opening the app and a pull, or photos and a folder) would write over each other's additions.
let adding: Promise<unknown> = Promise.resolve();
export function addPicked(picked: device.Picked[]) {
  const run = adding.then(() => addPickedNow(picked));
  adding = run.catch(() => {});
  return run;
}

async function addPickedNow(picked: device.Picked[]) {
  const base = state;
  const byPath = new Map(base.files.map((f) => [filePath(f), f]));
  // A library photo the drive holds under another name keeps that name, so it is not added a second time.
  const byAsset = new Map(base.files.flatMap((f) => (f.assetId ? [[f.assetId, f] as const] : [])));
  const fresh: VaultFile[] = [];
  const replaced = new Map<string, VaultFile>();
  const counts = { added: 0, changed: 0, unchanged: 0 };
  for (let p of picked) {
    let old = (p.assetId ? byAsset.get(p.assetId) : undefined) ?? byPath.get(p.path);
    // Another library photo already holds this name: this one gets a place of its own beside it.
    if (p.assetId && old?.assetId && old.assetId !== p.assetId) {
      const path = besidePath(p.path, p.assetId);
      p = { ...p, path, name: baseName(path) };
      old = byPath.get(path);
    }
    // A file that now stays where it is no longer needs the copy the app made of it earlier.
    if (old && !old.assetId && !old.ref && (p.ref || p.assetId)) device.forgetLocal(filePath(old));
    if (old && old.hash === p.hash) {
      counts.unchanged++;
      // The same file, found again: where it is read from is kept current.
      if (p.ref && old.ref !== p.ref) replaced.set(old.id, { ...old, ref: p.ref, uri: p.ref });
      continue;
    }
    const uri = await device.keepLocal(p);
    const now = Date.now();
    if (old) {
      replaced.set(old.id, { ...old, size: p.size, hash: p.hash, uri, updatedAt: now, assetId: p.assetId, ref: p.ref });
      counts.changed++;
    } else {
      const file: VaultFile = { id: uid(), name: p.name, path: p.path, kind: p.kind, size: p.size, hash: p.hash, uri, addedAt: now, updatedAt: now, assetId: p.assetId, ref: p.ref };
      fresh.push(file);
      byPath.set(p.path, file);
      counts.added++;
    }
  }
  // A file added again is no longer a deleted one.
  const deleted = { ...(base.deleted ?? {}) };
  // Deleted here and added again: the drives take it back out of their trash.
  const kept = [...new Set([...(base.kept ?? []), ...picked.filter((p) => p.path in deleted).map((p) => p.path)])];
  for (const p of picked) delete deleted[p.path];
  set({ deleted, kept, files: [...fresh.reverse(), ...base.files.map((f) => replaced.get(f.id) ?? f)] });
  return counts;
}

/** Adds every photo and video in the phone's library. `ask` false only looks when access was already given. */
export async function addLibrary(ask = true) {
  const scan = await device.scanLibrary(ask);
  if (scan.status === "denied" || scan.status === "unavailable") return { status: scan.status, counts: null, gone: 0, held: 0 };
  // Asking for all photos again brings back the ones taken out earlier.
  const skip = new Set(ask ? [] : (state.skipAssets ?? []));
  const wanted = scan.items.filter((p) => !p.assetId || !skip.has(p.assetId));
  const counts = await addPicked(wanted);
  set({ library: true, skipAssets: [...skip] });
  // A photo deleted in the Photos app counts as deleted here too: it leaves the list, and each drive moves its copy to the trash at its next backup.
  let gone = 0;
  if (scan.status === "all" && !state.sync) {
    const lost = goneFromPhone(state.files, scan.items, "library");
    gone = lost.length;
    if (gone > 0) {
      const drop = new Set(lost.map((f) => f.id));
      const at = Date.now();
      const deleted = { ...(state.deleted ?? {}) };
      for (const f of lost) deleted[filePath(f)] = at;
      set({ files: state.files.filter((f) => !drop.has(f.id)), deleted });
    }
  }
  return { status: scan.status, counts, gone, held: scan.items.length - wanted.length };
}

/** Adds a folder. Chosen again, the files that are no longer in it are deleted from the app, and go to the trash on the drives. */
export async function addFolder(pick: device.FolderPick) {
  const picked = pick.items;
  const counts = await addPicked(picked);
  if (pick.source) {
    const name = pick.source.name;
    // Choosing a folder again follows it again.
    set({ sources: { ...(state.sources ?? {}), [name]: pick.source.uri }, paused: (state.paused ?? []).filter((n) => n !== name), unread: (state.unread ?? []).filter((n) => n !== name) });
  }
  const lost = goneFromPhone(state.files, picked, "folder");
  const removed = lost.length > 0 ? await deleteFiles(lost.map((f) => f.id), { app: true, library: false }) : null;
  return { counts, removed };
}

/**
 * Folders whose files can't be read until the folder is chosen again. Their files stay in the folder, not in the app,
 * and an iPhone forgets a chosen folder when the app closes.
 */
export function foldersToChoose(s: State): string[] {
  const sources = s.sources ?? {};
  const used = new Set(s.files.filter((f) => f.ref).map((f) => filePath(f).split("/")[0]));
  const unread = new Set(s.unread ?? []);
  return Object.keys(sources).filter((name) => used.has(name) && (unread.has(name) || !device.folderReachable(sources[name])));
}

/** What one look at the added folders did: how many it read, how many files it left out because they were removed in the app, and whether it broke off. */
type FolderLook = { read: number; held: number; failed: boolean };
let looking: Promise<FolderLook> | null = null;

/** Stops or starts following an added folder. Stopping changes nothing in the list or on the drives. */
export function setFollowing(name: string, on: boolean) {
  const rest = (state.paused ?? []).filter((n) => n !== name);
  set({ paused: on ? rest : [...rest, name], unread: on ? state.unread : (state.unread ?? []).filter((n) => n !== name) });
}

/**
 * Where the phone keeps access to a chosen folder (Android): each added folder is looked at again by itself, on
 * opening the app and before a backup. New and changed files join, and files gone from the folder leave the list,
 * so the drives move their copies to the trash. A folder that can't be read, or reads as empty, changes nothing.
 */
export function refreshFolders(): Promise<FolderLook> {
  if (!device.folderAccessKept || state.sync) return Promise.resolve({ read: 0, held: 0, failed: false });
  looking ??= (async () => {
    // Counted by each look for itself: a pull that arrives while the look on opening the app is still going must not share its numbers.
    const look: FolderLook = { read: 0, held: 0, failed: false };
    try {
      const unread: string[] = [];
      const following = new Map(addedFolders(state.sources ?? {}, state.files, state.paused ?? []).map((f) => [f.name, f.following]));
      for (const [name, uri] of Object.entries(state.sources ?? {})) {
        // A folder with nothing left in the app is no longer followed, and neither is one the person stopped.
        if (!following.get(name)) continue;
        const pick = await device.rereadFolder(name, uri);
        if (state.sync) return look;
        // Left alone, and named on the first screen: a folder that can't be read is not taken as a folder emptied by hand.
        if (!pick || pick.items.length === 0) {
          unread.push(name);
          continue;
        }
        const vanished = state.vanished ?? [];
        look.read++;
        const back = rejoining(pick.items, state.deleted ?? {}, vanished);
        look.held += pick.items.length - back.length;
        await addPicked(back);
        const lost = goneFromPhone(state.files, pick.items, "folder");
        if (lost.length > 0) await deleteFiles(lost.map((f) => f.id), { app: true, library: false });
        const here = new Set(pick.items.map((p) => p.path));
        const next = [...vanished.filter((p) => !here.has(p)), ...lost.map(filePath)];
        if (next.length > 0 || vanished.length > 0) set({ vanished: next });
      }
      if (unread.join("\n") !== (state.unread ?? []).join("\n")) set({ unread });
    } catch {
      look.failed = true;
    } finally {
      looking = null;
    }
    return look;
  })();
  return looking;
}

/**
 * Asked for by pulling the first screen down: the same look at the photo library and the followed folders that
 * opening the app does, waited for. Says how many files joined, how many left and which folders couldn't be read; null while a backup runs.
 */
export async function recheckPhone(): Promise<{ added: number; changed: number; gone: number; held: number; unread: string[]; photos: "looked" | "off" | "denied" | "failed"; folders: number; foldersFailed: boolean } | null> {
  if (state.sync) return null;
  // A look already under way (the one on opening the app) is let finish first; the pull then gets a whole look of its own.
  if (looking) await looking;
  if (state.sync) return null;
  let held = 0;
  // What was really looked at is reported, so "nothing new" never stands for a look that didn't happen.
  let photos: "looked" | "off" | "denied" | "failed" = "off";
  const before = new Map(state.files.map((f) => [filePath(f), f.hash]));
  if (state.library) {
    try {
      const result = await addLibrary(false);
      photos = result.counts ? "looked" : "denied";
      held += result.held;
    } catch {
      photos = "failed";
    }
  }
  const look = await refreshFolders();
  held += look.held;
  const after = new Map(state.files.map((f) => [filePath(f), f.hash]));
  let added = 0;
  let changed = 0;
  let gone = 0;
  for (const [path, hash] of after) {
    if (!before.has(path)) added++;
    else if (before.get(path) !== hash) changed++;
  }
  for (const path of before.keys()) if (!after.has(path)) gone++;
  return { added, changed, gone, held, unread: foldersToChoose(state), photos, folders: look.read, foldersFailed: look.failed };
}

/** On opening the app: photos taken since last time join the backup without being asked for. */
export function refreshLibrary() {
  if (state.library && !state.sync) addLibrary(false).catch(() => {});
}

/** Where a deletion reaches: the app (and, at the next backup, the trash on its drives), the phone's photo library, or both. */
export type Where = { app: boolean; library: boolean };

/**
 * Deletes files. From the app: they leave the app now, and each drive moves its copy to its trash at its next backup.
 * From the photo library: the iPhone deletes the photo; with the app left out, the copies on the drives stay as they are.
 * Null when nothing was deleted. Undo is only there when no library photo was deleted.
 */
export async function deleteFiles(ids: readonly string[], where: Where = { app: true, library: true }): Promise<{ count: number; undo?: () => void } | null> {
  const gone = new Set(ids);
  // "From Photos only" concerns library photos alone.
  const removed = state.files.filter((f) => gone.has(f.id) && (where.app || (where.library && !!f.assetId)));
  if (removed.length === 0) return null;
  const assets = removed.flatMap((f) => (f.assetId ? [f.assetId] : []));
  const fromLibrary = where.library && assets.length > 0;
  if (fromLibrary && !(await device.deleteFromLibrary(assets))) return null;
  const before = state.files;
  const deletedBefore = state.deleted ?? {};
  const skipBefore = state.skipAssets ?? [];
  const drop = new Set(removed.map((f) => f.id));
  const at = Date.now();
  const deleted = { ...deletedBefore };
  if (where.app) for (const f of removed) deleted[filePath(f)] = at;
  const keptBefore = state.kept ?? [];
  set({
    kept: where.app ? keptBefore.filter((p) => !removed.some((f) => filePath(f) === p)) : keptBefore,
    files: before.filter((f) => !drop.has(f.id)),
    deleted,
    // Deleted here by hand: a look at its folder must not bring it back.
    vanished: where.app && state.vanished ? state.vanished.filter((p) => !removed.some((f) => filePath(f) === p)) : state.vanished,
    // A photo kept in the library must not come straight back into the app.
    skipAssets: fromLibrary ? skipBefore : [...new Set([...skipBefore, ...assets])],
  });
  // The app's own copies are deleted later, so Undo still has them for as long as its message can be on screen:
  // at the next deletion or backup, or after ten minutes.
  flushForgotten();
  let settled = false;
  const forget = () => {
    if (settled) return;
    settled = true;
    // A file added again in the meantime keeps its copy.
    const back = new Set(state.files.map(filePath));
    for (const f of removed) if (!f.assetId && !back.has(filePath(f))) device.forgetLocal(filePath(f));
  };
  const timer = setTimeout(forget, 600000);
  forgetting.push(forget);
  if (fromLibrary) return { count: removed.length };
  return {
    count: removed.length,
    undo: () => {
      // Too late once the copies are gone or a backup has moved them to the trash.
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Put back in their old places, keeping anything added since.
      const old = new Set(before.map((f) => f.id));
      set({ files: [...state.files.filter((f) => !old.has(f.id)), ...before], deleted: deletedBefore, skipAssets: skipBefore, kept: keptBefore });
    },
  };
}

const forgetting: (() => void)[] = [];
function flushForgotten() {
  for (const forget of forgetting.splice(0)) forget();
}

/** How many of these files are library photos, and how many of those are on no drive yet. */
export function photosAmong(s: Pick<State, "files" | "drives">, ids: readonly string[]): { photos: number; unsaved: number } {
  const picked = new Set(ids);
  let photos = 0;
  let unsaved = 0;
  for (const f of s.files) {
    if (!picked.has(f.id) || !f.assetId) continue;
    photos++;
    if (!s.drives.some((d) => d.manifest[filePath(f)] && !d.manifest[filePath(f)].missing)) unsaved++;
  }
  return { photos, unsaved };
}

function opened(link: DriveLink): Drive {
  return link.kind === "folder" ? device.openDrive(link.uri, null) : memoryDrive(link.manifest);
}

/** Encrypted files and older copies that are on the drive but missing from its record are listed again. A drive that can't be listed keeps its record as it is. */
type Listed = { path: string; size: number; at?: number }[];

// Hands the screen a turn, so it can draw and take touches during long work on a drive.
const breathe = (ms = 0) => new Promise<void>((r) => setTimeout(() => r(), ms));

async function withVersions(drive: Drive, manifest: Manifest, listed?: Listed): Promise<{ manifest: Manifest; adopted: number }> {
  const list = drive.listAll ?? drive.listVersions;
  if (!listed && !list) return { manifest, adopted: 0 };
  try {
    const found = listed ?? (await list!());
    return adoptVersions(manifest, found, await aboutsFor(drive, manifest, found));
  } catch {
    return { manifest, adopted: 0 };
  }
}

/** Files this drive holds that this phone does not: added from another phone, or taken off this one with the backup kept. */
export function driveOnly(s: Pick<State, "files" | "deleted">, drive: DriveLink): string[] {
  return onDriveOnly(drive.manifest, new Set(s.files.map(filePath)), s.deleted);
}

/** Where files brought back off a drive go: whether the photo library takes photos, and the folder chosen for the rest. */
type Plan = { library: boolean; root: string | null };

const topOf = (path: string) => (path.includes("/") ? path.slice(0, path.indexOf("/")) : "");

/** The folder a file was added from, when the app still knows it: open, or closed while other files of it are still listed. */
function sourceFor(path: string): { uri?: string; at?: "open" | "closed" } {
  const top = topOf(path);
  const uri = top ? state.sources?.[top] : undefined;
  if (!uri) return {};
  if (device.folderReachable(uri)) return { uri, at: "open" };
  return state.files.some((f) => f.ref && filePath(f).startsWith(`${top}/`)) ? { at: "closed" } : {};
}

const homeOf = (path: string, library: boolean) => homeFor(path, { library, keepsAccess: device.folderAccessKept, source: sourceFor(path).at });

/**
 * Asks for what bringing these files back needs, before anything is read or changed: the photo library for photos,
 * and a folder for files that have no folder of their own left on this phone.
 */
async function planFor(link: DriveLink, paths: readonly string[]): Promise<Plan | "canceled" | "wrong"> {
  if (link.kind !== "folder") return { library: false, root: null };
  const missing = paths.filter((p) => !state.files.some((f) => filePath(f) === p));
  const library = missing.some((p) => homeFor(p, { library: true, keepsAccess: true }) === "library") && (await device.libraryWritable());
  if (!missing.some((p) => homeOf(p, library) === "folder")) return { library, root: null };
  try {
    const root = await device.pickSaveFolder();
    return root ? { library, root } : "canceled";
  } catch {
    return "wrong";
  }
}

/** Brings a file that is on a drive back onto the phone: where `homeFor` says it goes. False when it could not be fetched. */
async function backOntoPhone(link: DriveLink, path: string, manifest: Manifest, plan: Plan, library?: readonly device.Picked[]): Promise<boolean> {
  if (state.files.some((f) => filePath(f) === path)) return true;
  const entry = manifest[path];
  const found = entry ? newestCopy(path, entry) : null;
  if (!entry || !found) return false;
  // It keeps the form it has on the drive, so adding it never rewrites the copy that is already there.
  if (state.encrypt && !found.sealed && !isPlain(path, state.plain ?? [])) set({ plain: [...(state.plain ?? []), path] });
  if (link.kind !== "folder") {
    // The practice drive holds no data: the file is only listed.
    if (link.kind !== "practice") return false;
    const now = Date.now();
    const kind = /\.(jpe?g|png|heic|heif|gif|webp|mov|mp4|m4v)$/i.test(path) ? "photo" : "file";
    set({ files: [{ id: uid(), name: baseName(path), path, kind, size: entry.size, hash: entry.hash, uri: "", addedAt: now, updatedAt: now }, ...state.files] });
    return true;
  }
  const copy = { driveUri: link.uri, path: found.path, sealed: found.sealed, name: baseName(path) };
  try {
    const home = homeOf(path, plan.library);
    if (home === "blocked") return false;
    if (home === "library") {
      // Deleted from the app only: it is still in Photos, so it only has to be listed again.
      const still = state.library ? (library ?? (await device.scanLibrary(false)).items).find((p) => p.path === path) : undefined;
      const photo = still ?? (await device.fetchIntoLibrary(copy, path));
      if (!photo) return false;
      set({ skipAssets: (state.skipAssets ?? []).filter((a) => a !== photo.assetId) });
      await addPicked([photo]);
      return true;
    }
    // It keeps the fingerprint the drive knows it by, so the copy it came from is not written again.
    if (home === "app") {
      await addPicked([{ ...(await device.fetchForApp(copy, path)), hash: entry.hash }]);
      return true;
    }
    // A file of its own in a folder, read from there afterwards like any added folder: the app keeps no copy.
    const top = topOf(path);
    const kept = home === "source" ? sourceFor(path).uri : undefined;
    const root = kept ?? plan.root;
    if (!root) return false;
    const got = await device.fetchIntoFolder(copy, root, kept ? path.slice(top.length + 1) : path, path, entry.size);
    await addPicked([{ ...got, hash: entry.hash }]);
    if (top && !kept) set({ sources: { ...(state.sources ?? {}), [top]: device.folderInside(root, top) } });
    return true;
  } catch {
    return false;
  } finally {
    device.clearPreviews();
  }
}

export type Brought = { added: number; failed: number; waiting: number };

/**
 * Adds files that are only on a drive to this phone: photos into the photo library, other files into their folder or
 * one the person chooses. The screen is held on meanwhile. One bad file never stops the rest. Null when the drive
 * can't be used right now, "canceled" when no folder was chosen, "wrong" when the chosen folder can't be written to.
 */
export async function addFromDrive(id: string, paths: readonly string[], onProgress?: (done: number, name: string) => void): Promise<Brought | "canceled" | "wrong" | null> {
  const link = state.drives.find((d) => d.id === id);
  if (!link || state.sync || !driveOnline(link)) return null;
  const plan = await planFor(link, paths);
  if (typeof plan === "string") return plan;
  const photos = state.library && plan.library && paths.some((p) => p.startsWith("Photos/"));
  const library = photos ? (await device.scanLibrary(false).catch(() => null))?.items : undefined;
  let added = 0;
  let failed = 0;
  // Files whose folder has to be chosen again first.
  let waiting = 0;
  device.keepScreenOn("add", true);
  try {
    for (const [i, path] of paths.entries()) {
      onProgress?.(i, baseName(path));
      if (await backOntoPhone(link, path, link.manifest, plan, library)) added++;
      else {
        failed++;
        if (homeOf(path, plan.library) === "blocked") waiting++;
        // An unplugged drive fails every file after it.
        if (!driveOnline(link)) {
          failed += paths.length - i - 1;
          break;
        }
      }
    }
  } finally {
    device.keepScreenOn("add", false);
  }
  // No longer deleted files on this phone.
  const deleted = { ...(state.deleted ?? {}) };
  for (const path of paths) if (state.files.some((f) => filePath(f) === path)) delete deleted[path];
  set({ deleted });
  return { added, failed, waiting };
}

/**
 * Sends files a drive holds, and this phone does not, to the trash instead of adding them here: they count as deleted
 * on this phone from now, so every drive moves its copy to the trash at its next backup. Nothing is written now.
 * Returns the undo, which works until a backup has moved them.
 */
export function trashFromDrive(paths: readonly string[]): () => void {
  const held = new Set(state.files.map(filePath));
  const mine = paths.filter((p) => !held.has(p));
  const before = state.deleted ?? {};
  const at = Date.now();
  const deleted = { ...before };
  for (const p of mine) deleted[p] = at;
  set({ deleted });
  return () => {
    const now = { ...(state.deleted ?? {}) };
    for (const p of mine) {
      if (now[p] !== at) continue;
      if (p in before) now[p] = before[p];
      else delete now[p];
    }
    set({ deleted: now });
  };
}

/**
 * Takes files out of a drive's trash and brings them back onto this phone. "phone" when they are on the phone again,
 * "drive" when they only left the trash, "canceled" or "wrong" when no usable folder was chosen for them (nothing is
 * changed then), null when the drive could not be read.
 */
export async function putBackFromTrash(id: string, paths: readonly string[]): Promise<"phone" | "drive" | "canceled" | "wrong" | null> {
  const link = state.drives.find((d) => d.id === id);
  // The drive at this address has to be this very drive: another one plugged in at it is never read or changed in its name.
  if (!link || state.sync || !driveOnline(link)) return null;
  // Asked before the drive is touched, so backing out leaves the trash as it was.
  const plan = await planFor(link, paths);
  if (typeof plan === "string") return plan;
  let manifest: Manifest;
  try {
    manifest = await putBack(opened(link), paths);
    set({ drives: state.drives.map((d) => (d.id === id ? { ...d, manifest } : d)) });
  } catch {
    return null;
  }
  // No longer a deleted file, whether or not it makes it back onto the phone: no drive should move it to its trash now.
  const deleted = { ...(state.deleted ?? {}) };
  for (const path of paths) delete deleted[path];
  // Kept from now on, so the other drives take it out of their trash too.
  set({ deleted, kept: [...new Set([...(state.kept ?? []), ...paths])] });
  let all = true;
  device.keepScreenOn("add", true);
  try {
    for (const path of paths) if (!(await backOntoPhone(link, path, manifest, plan))) all = false;
  } finally {
    device.keepScreenOn("add", false);
  }
  return all ? "phone" : "drive";
}

/**
 * Deletes files in a drive's trash for good. The trash days are counted from the date on the drive; `early` deletes
 * before they are up, which the Trash screen asks about first. Null when the drive could not be read.
 */
export async function emptyTrash(id: string, paths: readonly string[], early = false, step?: (removed: number) => void): Promise<{ removed: number; refused: number } | null> {
  const link = state.drives.find((d) => d.id === id);
  // The drive at this address has to be this very drive: another one plugged in at it is never read or changed in its name.
  if (!link || state.sync || !driveOnline(link)) return null;
  try {
    // The screen gets a turn before the drive is touched and after each file, so its spinner shows and counts.
    await breathe(50);
    const result = await purgeTrash(opened(link), paths, Date.now(), trashDaysOf(state), early, async (removed) => {
      step?.(removed);
      await breathe();
    });
    set({ drives: state.drives.map((d) => (d.id === id ? { ...d, manifest: result.manifest } : d)) });
    return { removed: result.removed, refused: result.refused };
  } catch {
    return null;
  }
}

/** Looks at what is really on a drive. Returns how many files are gone from it, or null when it could not be read. */
export async function recheckDrive(id: string): Promise<number | null> {
  const link = state.drives.find((d) => d.id === id);
  // The drive at this address has to be this very drive: another one plugged in at it is never read or changed in its name.
  if (!link || state.sync || !driveOnline(link)) return null;
  if (link.kind !== "folder") return 0;
  // Reading a full drive takes a moment: the drive's page says so meanwhile.
  set({ reading: link.name });
  try {
    await breathe(50);
    const drive = device.openDrive(link.uri, null);
    const record = parseManifest(await drive.readText(MANIFEST_PATH));
    // One listing of the drive answers for nearly every file. Asking the drive about each file in turn is slow,
    // above all on Android, so only a file the listing does not show is asked about by itself.
    let listed: Listed | undefined;
    try {
      listed = await drive.listAll?.();
    } catch {
      listed = undefined;
    }
    await breathe();
    const seen = new Set((listed ?? []).map((f) => f.path));
    let asked = 0;
    const result = await recheck(record, async (path) => {
      if (seen.has(path)) return true;
      if (++asked % 20 === 0) await breathe();
      return drive.exists!(path);
    });
    const found = await withVersions(drive, result.manifest, listed);
    if (result.gone > 0 || found.adopted > 0) await drive.writeText(MANIFEST_PATH, JSON.stringify(found.manifest));
    set({ drives: state.drives.map((d) => (d.id === id ? { ...d, manifest: found.manifest } : d)) });
    return result.gone;
  } catch {
    return null;
  } finally {
    set({ reading: null });
  }
}

/** Lets the person choose a folder on a drive. `replace` re-links a drive that is no longer found. */
/**
 * `sameId` is asked when the drive carries the id of a drive already on the list and that is not the row being
 * re-linked: "same" when it is that drive, "new" when it is another drive that needs an id of its own, null to back out.
 * `relink` is asked when Choose again is given a blank drive or one with an id no row has: "new" adds it as a drive of
 * its own, "replace" lets the row take it over, null backs out and writes nothing.
 */
export async function chooseDrive(
  replace?: string,
  sameId?: (known: string) => Promise<"same" | "new" | null>,
  relink?: (row: string, blank: boolean) => Promise<"new" | "replace" | null>,
): Promise<boolean> {
  // True when Choose again was pressed for one drive and the person says the drive picked is a new one.
  let apart = false;
  let link: DriveLink;
  if (device.foldersAvailable) {
    const picked = await device.pickDrive();
    if (!picked) return false;
    // A drive that already holds a backup keeps its record of what is on it.
    // Reading a full drive takes a moment: the screens say so meanwhile.
    set({ reading: picked.name });
    let manifest: Manifest;
    let mark: string | undefined;
    let fresh = false;
    const drive = device.openDrive(picked.uri, null);
    let said: string | null = null;
    try {
      // Lets the screen show that before the drive is read.
      await new Promise<void>((r) => setTimeout(() => r(), 50));
      const found = await withVersions(drive, parseManifest(await drive.readText(MANIFEST_PATH)));
      if (found.adopted > 0) await drive.writeText(MANIFEST_PATH, JSON.stringify(found.manifest)).catch(() => {});
      manifest = found.manifest;
      // The drive's own name, given the first time it is chosen: it tells this drive from another at the same address.
      said = await drive.readText(SETTINGS_PATH).catch(() => null);
      mark = markOf(said) ?? undefined;
      fresh = !mark;
    } finally {
      set({ reading: null });
    }
    // Two drives can end up carrying one id (a drive copied onto another, or stamped by a build that mixed them up).
    // Adding a drive, or re-linking a row that has no id yet, with a drive that carries another row's id is asked about.
    const twin = mark ? state.drives.find((d) => d.mark === mark) : undefined;
    const row = replace ? state.drives.find((d) => d.id === replace) : undefined;
    if (twin && twin.id !== replace && !row?.mark && sameId) {
      const answer = await sameId(twin.name);
      if (!answer) return false;
      fresh = answer === "new";
    }
    // Choose again takes the row's own drive without a word. A blank drive, or one with an id no row has, may be a
    // mix-up: the row would silently become another drive, so the person says which it is.
    const doubt = row ? relinkDoubt(row.mark, fresh ? undefined : mark, state.drives.map((d) => d.mark)) : null;
    if (row && doubt && relink) {
      const answer = await relink(row.name, doubt === "blank");
      if (!answer) return false;
      apart = answer === "new";
    }
    if (fresh) {
      // An id counts only once it is on the drive: without it the drive could not be told from another later.
      mark = uid();
      try {
        await drive.writeText(SETTINGS_PATH, withMark(said, mark));
      } catch {
        mark = undefined;
      }
    }
    const others = state.drives.map((d) => d.name);
    link = { id: uid(), name: driveNickname(picked.name, others), folder: picked.name, kind: "folder", uri: picked.uri, manifest, mark };
  } else {
    const n = state.drives.filter((d) => d.kind === "practice").length + 1;
    link = { id: uid(), name: `Practice drive ${n}`, kind: "practice", uri: "", manifest: {} };
  }
  const drives = state.drives.slice();
  // A drive this phone already knows by its name is that drive, whichever row was tapped.
  const known = link.mark ? drives.findIndex((d) => d.mark === link.mark) : -1;
  const at = known >= 0 ? known : replace && !apart ? drives.findIndex((d) => d.id === replace) : -1;
  // What is on the drive is the record: the app's own memory of it is replaced.
  // The name the person knows it by stays.
  if (at >= 0) drives[at] = { ...drives[at], uri: link.uri, folder: link.folder, manifest: link.manifest, mark: link.mark };
  else drives.push(link);
  set({ drives, selected: at >= 0 ? drives[at].id : link.id });
  return true;
}

/** Gives a drive the name it goes by in the app. The folder on the drive is not renamed. */
export function renameDrive(id: string, name: string) {
  const clean = name.trim().slice(0, 30);
  if (clean) set({ drives: state.drives.map((d) => (d.id === id ? { ...d, name: clean } : d)) });
}

export function removeDrive(id: string): () => void {
  const before = state.drives;
  set({ drives: before.filter((d) => d.id !== id) });
  return () => set({ drives: before });
}

/**
 * Clears backup history on this phone: the given backups (one drive's), or all of it. Nothing on any drive is touched.
 * Returns the undo, which puts them back around any backup made since.
 */
export function clearHistory(runs?: readonly Run[]): () => void {
  const gone = runs ? state.log.filter((r) => runs.includes(r)) : state.log;
  set({ log: state.log.filter((r) => !gone.includes(r)) });
  return () => set({ log: mergeLog(state.log, gone) });
}

export function setToastSeconds(toastSeconds: number) {
  setToastHold(toastSeconds);
  set({ toastSeconds });
}

export function setKeep(keep: number) {
  set({ keep: keepOf(keep) });
}

export function setEncrypt(encrypt: boolean) {
  set({ encrypt });
  device.setRecordSealed(encrypt && hidesAny(state.hide));
}

/** What the drives keep out of sight from now on. Files already on a drive stay as they were written. */
export function setHide(patch: Hide) {
  const hide = { ...state.hide, ...patch };
  set({ hide });
  device.setRecordSealed(state.encrypt && hidesAny(hide));
}

export const trashDaysOf = (s: Pick<State, "trashDays">) => (TRASH_CHOICES.includes(s.trashDays ?? 0) ? s.trashDays! : TRASH_DAYS);

export function setTrashDays(trashDays: number) {
  set({ trashDays });
}

export function setTrashAuto(trashAuto: boolean) {
  set({ trashAuto });
}

/** Backs up to one drive: the chosen one. Only new and changed files are written. */
let starting = false;

const settingsNow = (s: State): DriveSettings => ({
  encrypt: s.encrypt,
  plain: [...(s.plain ?? [])].sort(),
  keep: keepOf(s.keep),
  trashDays: trashDaysOf(s),
  trashAuto: !!s.trashAuto,
  hideNames: !!s.hide?.names,
  hideSizes: !!s.hide?.sizes,
  hideDates: !!s.hide?.dates,
});

export type SettingsQuestion = { driveId: string; drive: string; ask: SettingName[]; theirs: Partial<DriveSettings>; lines: string[] };

/**
 * Compares this phone's settings with the ones a drive carries: the drive the next backup goes to, or the named one when
 * it is plugged in. Any setting that differs, whichever side changed it, comes back as a question for the person.
 * Null when nothing is asked.
 */
export async function checkDriveSettings(id?: string): Promise<SettingsQuestion | null> {
  const target = id ? (state.drives.find((d) => d.id === id && driveOnline(d)) ?? null) : targetDrive(state);
  if (!target || target.kind !== "folder" || state.sync) return null;
  try {
    const drive = device.openDrive(target.uri, null);
    const text = await drive.readText(SETTINGS_PATH);
    const theirs = parseSettings(text);
    const mine = settingsNow(state);
    const { ask, write } = settle(mine, theirs);
    if (ask.length > 0 && theirs) return { driveId: target.id, drive: target.name, ask, theirs, lines: settingLines(ask, mine, theirs) };
    // The id the drive already carries is kept: a phone never puts one drive's id on another.
    if (write) await drive.writeText(SETTINGS_PATH, JSON.stringify({ ...mine, drive: markOf(text) ?? target.mark }));
  } catch {
    // A drive that can't be read is reported by the backup itself.
  }
  return null;
}

/** The person's answer: take the drive's settings onto this phone, or put this phone's onto the drive. False when the drive couldn't be written. */
export async function answerDriveSettings(q: SettingsQuestion, useDrive: boolean): Promise<boolean> {
  const link = state.drives.find((d) => d.id === q.driveId);
  // The person may have swapped drives while the question was up: the answer is only ever written to the drive it was about.
  if (!link || !driveOnline(link)) return false;
  const mine = useDrive ? adopt(settingsNow(state), q.theirs, q.ask) : settingsNow(state);
  try {
    const drive = device.openDrive(link.uri, null);
    const own = markOf(await drive.readText(SETTINGS_PATH).catch(() => null));
    await drive.writeText(SETTINGS_PATH, JSON.stringify({ ...mine, drive: own ?? link.mark }));
  } catch {
    return false;
  }
  if (useDrive) {
    const hide = { names: mine.hideNames, sizes: mine.hideSizes, dates: mine.hideDates };
    set({ encrypt: mine.encrypt, plain: mine.plain, keep: mine.keep, trashDays: mine.trashDays, trashAuto: mine.trashAuto, hide });
    device.setRecordSealed(mine.encrypt && hidesAny(hide));
  }
  return true;
}

let stopAsked = false;
/**
 * Stops the backup that is running. The file being written is finished first, so nothing half written is left on the
 * drive; the rest waits for the next backup.
 */
export function stopSync() {
  if (!state.sync || stopAsked) return;
  stopAsked = true;
  set({ sync: { ...state.sync, stopping: true } });
}

/** One backup to the chosen drive. The screen is held on until it ends, however it ends, so the phone does not lock and stop it. */
export async function runSync(): Promise<Run | null> {
  if (state.sync || starting) return null;
  device.keepScreenOn("backup", true);
  try {
    return await backup();
  } finally {
    device.keepScreenOn("backup", false);
  }
}

async function backup(): Promise<Run | null> {
  if (state.sync || starting) return null;
  if (!targetDrive(state)) return null;
  // Photos deleted on the phone since the app was opened are noticed first, so this backup moves them to the trash.
  // So are files deleted from an added folder, and files new in it, where the phone still has the folder.
  starting = true;
  try {
    if (state.library) await addLibrary(false);
  } catch {}
  try {
    await refreshFolders();
  } catch {
  } finally {
    starting = false;
  }
  const target = targetDrive(state);
  if (!target) return null;
  flushForgotten();
  const encrypt = state.encrypt;
  const files = state.files.map((f) => ({ ...f, sealed: sealedOf(state, f), uri: f.uri || f.assetId ? device.localUri(f) : "" }));
  const untrash = new Set(state.kept ?? []);
  const total = files.filter((f) => stepOn(f, target, state) !== "same").length;
  let steps: Step[] = [];
  let missing = 0;
  let trashed = 0;
  let asked = 0;
  let purged = 0;
  let relocated = 0;
  let done = 0;
  let failed: Run["failed"];
  let stoppedAt: string | undefined;
  let reason: string | undefined;
  let current = "";
  let writing = false;
  let stopped = false;
  stopAsked = false;
  set({ sync: { stopping: stopAsked || undefined, name: "", done: 0, total } });

  let key: device.Key | null = null;
  if (encrypt && target.kind === "folder") {
    key = await device.encryptionKey().catch(() => null);
    if (!key) failed = "encryption";
  }

  if (!failed) {
    const seen: Step[] = [];
    try {
      const drive: Drive = target.kind === "folder" ? device.openDrive(target.uri, key) : memoryDrive(target.manifest, 450);
      const result = await syncToDrive(files, drive, {
        keep: keepOf(state.keep),
        deleted: state.deleted,
        untrash,
        hide: encrypt ? state.hide : undefined,
        purgeAfterDays: state.trashAuto ? trashDaysOf(state) : undefined,
        stop: () => stopAsked,
        onLook: (file) => {
          current = file.name;
          writing = false;
          set({ sync: { stopping: stopAsked || undefined, name: file.name, done, total, checking: true } });
        },
        onFile: (file, step) => {
          seen.push(step);
          current = file.name;
          writing = step !== "same";
          if (step !== "same") set({ sync: { stopping: stopAsked || undefined, name: file.name, done: done++, total } });
          // A photo that turned out to be on the drive already still counts as dealt with.
          else if (planFile(target.manifest[filePath(file)], file) !== "same") set({ sync: { stopping: stopAsked || undefined, name: file.name, done: done++, total, checking: true } });
        },
      });
      missing = result.missing.length;
      trashed = result.trashed;
      asked = result.asked.length;
      purged = result.purged;
      relocated = result.relocated;
      stopped = !!result.stopped;
      // A photo the drive already holds under another name takes that name in the app.
      const moved = result.moved;
      if (Object.keys(moved).length > 0) {
        set({ files: state.files.map((f) => (moved[f.id] ? { ...f, path: moved[f.id], name: baseName(moved[f.id]) } : f)) });
      }
      set({ drives: state.drives.map((d) => (d.id === target.id ? { ...d, manifest: result.manifest, lastSyncAt: Date.now() } : d)) });
    } catch (error) {
      failed = "drive";
      stoppedAt = current || undefined;
      reason = String((error as Error)?.message ?? error).slice(0, 160);
      // A file that was being written when it failed did not make it.
      if (writing && seen.length > 0 && seen[seen.length - 1] !== "same") seen.pop();
      // What was written before the drive went away is on record there; read it back so the app agrees.
      try {
        const manifest = parseManifest(await device.openDrive(target.uri, null).readText(MANIFEST_PATH));
        set({ drives: state.drives.map((d) => (d.id === target.id ? { ...d, manifest } : d)) });
      } catch {}
    }
    steps = seen;
  }

  const run: Run = {
    at: Date.now(),
    written: steps.filter((s) => s === "new").length,
    updated: steps.filter((s) => s === "changed").length,
    skipped: steps.filter((s) => s === "same").length,
    failed,
    stoppedAt,
    reason,
    stopped: stopped || undefined,
    missing: missing || undefined,
    trashed: trashed || undefined,
    asked: asked || undefined,
    purged: purged || undefined,
    relocated: relocated || undefined,
    drive: target.name,
    driveId: target.id,
  };
  stopAsked = false;
  set({ sync: null, lastRun: run, log: trimLog([run, ...state.log]) });
  return run;
}

/** The small print under a drive's name: its own short id, or the folder's name for a drive not chosen since ids existed. */
export function driveId(d: Pick<DriveLink, "mark" | "folder" | "name">): string | undefined {
  if (d.mark) return `ID ${driveCode(d.mark)}`;
  return d.folder && d.folder !== d.name ? d.folder : undefined;
}

/** Which drive a backup went to: the name it goes by now, and its short id. */
export function runDrive(run: Run, drives: readonly DriveLink[]): { name: string; id?: string } | null {
  // Backups made before drives had short names only recorded the name of the time, which was the id.
  const d = drives.find((o) => o.id === run.driveId) ?? (run.drive ? drives.find((o) => o.name === run.drive || o.folder === run.drive) : undefined);
  if (d) return { name: d.name, id: driveId(d) };
  return run.drive ? { name: run.drive } : null;
}

export function runSummary(run: Run): string {
  if (run.failed === "encryption") return "Nothing was written: encryption isn't available in this version of the app yet.";
  const parts = [
    run.written ? `${run.written} new` : "",
    run.updated ? `${run.updated} changed` : "",
    run.skipped ? `${run.skipped} unchanged and skipped` : "",
    run.relocated ? `${run.relocated} of those moved or renamed on the phone and not copied again` : "",
    run.missing ? `${run.missing} couldn't be read from this phone` : "",
    run.trashed ? `${run.trashed} moved to the trash` : "",
    run.asked ? `${run.asked} deleted on another phone and left for you to decide` : "",
    run.purged ? `${run.purged} deleted for good from the trash` : "",
  ].filter(Boolean);
  const text = parts.length ? parts.join(", ") : "Nothing to write";
  if (run.stopped) return `You stopped this backup. ${text}. What was copied is kept; back up again to carry on.`;
  if (!run.failed) return `${text}.`;
  const where = run.stoppedAt ? `The backup stopped at “${run.stoppedAt}”` : "The drive couldn't be read";
  return `${where}. ${text}.${run.reason ? ` (${run.reason})` : ""}`;
}
