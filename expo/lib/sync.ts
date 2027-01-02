// The backup rules, free of any phone API so they can be tested: what gets written, what is skipped,
// and how older copies are kept on the drive.
import { WrongKey } from "./seal";

export type VaultFile = {
  id: string;
  name: string;
  kind: "photo" | "file";
  size: number;
  /** Fingerprint of the content; two files with the same one hold the same data. */
  hash: string;
  /** Where the phone's copy can be read from (set by the device layer at sync time). */
  uri: string;
  addedAt: number;
  updatedAt: number;
  /** True when the copy on the drive must be encrypted. */
  sealed?: boolean;
  /** Where the file sits on the drive, folders included ("Photos/IMG_1.HEIC"). Defaults to its name. */
  path?: string;
  /** Set for a photo or video that stays in the phone's photo library. */
  assetId?: string;
  /** Where the original stays, for a file read in place from a chosen folder. The app holds no copy of it. */
  ref?: string;
};

export function filePath(file: Pick<VaultFile, "name" | "path">): string {
  return file.path ?? file.name;
}

export const baseName = (path: string) => path.split("/").pop() ?? path;

/** A backup goes to one drive at a time: the chosen one when it is plugged in, otherwise the first that is. */
export function pickTarget<T extends { id: string }>(drives: readonly T[], selectedId: string | undefined, isOnline: (d: T) => boolean): T | null {
  const online = drives.filter(isOnline);
  return online.find((d) => d.id === selectedId) ?? online[0] ?? null;
}

/**
 * The drives one "back up all" goes through, one after another and never two at once:
 * every plugged-in drive with something waiting, the chosen drive first, the rest in their listed order.
 */
export function backupQueue<T extends { id: string }>(drives: readonly T[], selectedId: string | undefined, isOnline: (d: T) => boolean, hasWork: (d: T) => boolean): T[] {
  const due = drives.filter((d) => isOnline(d) && hasWork(d));
  return [...due.filter((d) => d.id === selectedId), ...due.filter((d) => d.id !== selectedId)];
}

/**
 * What a newly chosen drive is called in the app. A folder with a plain name keeps it; one that is only a long
 * id ("DCBFF800-F326-32F6-B54A-9389A4F82352") becomes "Drive 1", "Drive 2", taking the first number not in use.
 */
export function driveNickname(folder: string, taken: readonly string[]): string {
  const id = /^[0-9A-Fa-f]{4,}(-[0-9A-Fa-f]{2,})+$/.test(folder) || folder.length > 24 || !folder.trim();
  if (!id) return folder;
  for (let n = 1; ; n++) if (!taken.includes(`Drive ${n}`)) return `Drive ${n}`;
}

export type Version = { savedAt: number; hash: string; size: number; path: string };
export type Entry = {
  hash: string;
  size: number;
  syncedAt: number;
  versions: Version[];
  sealed?: boolean;
  path?: string;
  /** Set by a recheck when the latest copy was deleted from the drive by hand; its older copies may still be there. */
  missing?: boolean;
  /** When this drive recorded the file as deleted. From then it sits in the drive's trash, older copies and all. */
  trashedAt?: number;
  /** When the file was last put back out of the trash. */
  restoredAt?: number;
  /** Fingerprint of the data itself, for a library photo, whose `hash` changes when it is restored or comes from another phone. */
  content?: string;
  /** Other fingerprints the same data goes by: the same photo has a different `hash` on each phone that holds it. */
  also?: string[];
};
export type Manifest = Record<string, Entry>;

/** A place files are written to: a folder on the DAS, or a stand-in for practice and tests. */
export interface Drive {
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<void>;
  /** `wrap` is what an encrypted copy says about itself inside the encryption, and whether its size is rounded up. */
  copyIn(localUri: string, path: string, sealed?: boolean, wrap?: Wrap): Promise<void>;
  /**
   * What an encrypted copy on the drive says about itself. Null when it says nothing. Throws `WrongKey` when the
   * phone's key is not the one it was locked with, and any other error when the copy is empty, cut short or unreadable.
   */
  aboutOf?(path: string): Promise<{ path?: string; at?: number } | null>;
  move(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** False when the phone's copy cannot be read right now (a photo that will not download, a deleted file). */
  canRead?(localUri: string): Promise<boolean>;
  /** Whether a file is really on the drive. */
  exists?(path: string): Promise<boolean>;
  /** Fingerprint of the data in the phone's copy. Null when it cannot be read. */
  fingerprint?(localUri: string): Promise<string | null>;
  /** Every file in the drive's folder of older copies, as it really is on the drive. */
  listVersions?(): Promise<{ path: string; size: number }[]>;
  /** Every file on the drive, older copies included, with when each was last written. */
  listAll?(): Promise<{ path: string; size: number; at?: number }[]>;
  /** Fingerprint of the readable data in a copy on the drive, for copies written before fingerprints were recorded. */
  contentOf?(path: string, sealed: boolean): Promise<string | null>;
}

export const MANIFEST_PATH = "_flashkeep.json";
export const VERSIONS_DIR = "_versions";
export const DEFAULT_KEEP = 10;
/** The most older versions a file can have. The person chooses any number from 0 up to this. */
export const MAX_KEEP = 10;
export const keepOf = (n: number | undefined) => (Number.isFinite(n) ? Math.min(MAX_KEEP, Math.max(0, Math.floor(n!))) : DEFAULT_KEEP);

export type Step = "new" | "changed" | "same";

/** A deleted file stays in a drive's trash at least this long before it can be deleted for good. */
export const TRASH_DAYS = 90;
/** The lengths the person can choose between. */
export const TRASH_CHOICES = [30, 60, 90];
const DAY = 86400000;

/** What the person chose to keep out of sight of anyone holding a drive. Only encrypted files can be hidden. */
export type Hide = { names?: boolean; sizes?: boolean; dates?: boolean };
export const hidesAny = (hide: Hide | undefined) => !!hide && (!!hide.names || !!hide.sizes || !!hide.dates);
export type Wrap = { path: string; at: number; pad?: boolean };

/** Files whose names are hidden sit here under meaningless names; the record, and each file itself, says what they are. */
export const HIDDEN_DIR = "_data";
export const isHiddenPath = (path: string) => path.startsWith(`${HIDDEN_DIR}/`);
// Not a secret, only a name that says nothing and is not in use.
const randomId = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");

/** The date is the one the drive recorded, so every phone that uses the drive gets the same answer. */
export const purgeableAt = (entry: Pick<Entry, "trashedAt">, days = TRASH_DAYS) => (entry.trashedAt ?? Infinity) + days * DAY;
export const canPurge = (entry: Pick<Entry, "trashedAt">, now: number, days = TRASH_DAYS) => now >= purgeableAt(entry, days);

/** Whether a file deleted on a phone at `at` still has to go into this drive's trash. A copy written or put back since stays. */
export function dueForTrash(entry: Entry | undefined, at: number): boolean {
  return !!entry && !entry.trashedAt && entry.syncedAt < at && (entry.restoredAt ?? 0) < at;
}

/**
 * Files found in a folder that was added again which this phone deleted in the app earlier and no longer holds.
 * They are not brought back without asking: the person may have forgotten deleting them.
 */
export function deletedBefore(found: readonly { path: string }[], held: ReadonlySet<string>, deleted: Readonly<Record<string, number>> = {}): string[] {
  return [...new Set(found.map((f) => f.path).filter((path) => path in deleted && !held.has(path)))];
}

/**
 * Photos found in the library that were removed in the app earlier and are still on the phone.
 * They stay out of the app until the person says to bring them back.
 */
export function leftOut<T extends { assetId?: string }>(found: readonly T[], skip: readonly string[] = []): T[] {
  const out = new Set(skip);
  return found.filter((p) => !!p.assetId && out.has(p.assetId));
}

/**
 * Files the app holds that are no longer where they came from, so they count as deleted on the phone.
 * `found` is a fresh look at the photo library, or at a folder chosen again (its first path names the folder).
 * An empty look proves nothing and deletes nothing.
 */
export function goneFromPhone<T extends { path?: string; name: string; assetId?: string }>(
  have: readonly T[],
  found: readonly { path: string; assetId?: string }[],
  from: "library" | "folder",
): T[] {
  if (found.length === 0) return [];
  const paths = new Set(found.map((f) => f.path));
  if (from === "library") {
    const ids = new Set(found.map((f) => f.assetId));
    return have.filter((f) => !!f.assetId && !ids.has(f.assetId) && !paths.has(filePath(f)));
  }
  const root = `${found[0].path.split("/")[0]}/`;
  if (!found[0].path.includes("/")) return [];
  return have.filter((f) => !f.assetId && filePath(f).startsWith(root) && !paths.has(filePath(f)));
}

/**
 * The folders to choose again: files are read from them in place and the phone has let go of the folder (an iPhone
 * does when the app closes) or the folder is gone.
 */
export function foldersUnread<T extends { path?: string; name: string; ref?: string }>(
  sources: Readonly<Record<string, string>>,
  files: readonly T[],
  reachable: (uri: string) => boolean,
): string[] {
  const linked = new Set(files.filter((f) => f.ref).map((f) => filePath(f).split("/")[0]));
  return Object.keys(sources).filter((name) => linked.has(name) && !reachable(sources[name]));
}

/** Encrypted copies carry this ending on the drive, so nobody mistakes them for the readable file. */
export const SEALED_SUFFIX = ".flashkeep";

export const hiddenPath = (id: string) => `${HIDDEN_DIR}/${id.slice(0, 2)}/${id}${SEALED_SUFFIX}`;

export function diskName(file: Pick<VaultFile, "name" | "path" | "sealed">): string {
  return file.sealed ? `${filePath(file)}${SEALED_SUFFIX}` : filePath(file);
}

/** An older copy keeps the form it was written in, whatever the file's setting is now. */
export const isSealedPath = (path: string) => path.endsWith(SEALED_SUFFIX);

/** A path on the drive without its encrypted ending. */
export function unsealedPath(path: string): string {
  return isSealedPath(path) ? path.slice(0, -SEALED_SUFFIX.length) : path;
}

const dirOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

/**
 * Files left readable on the drives while encryption is on. A rule is one file's path, or a folder,
 * which also covers whatever is added to it later.
 */
export function isPlain(path: string, rules: readonly string[]): boolean {
  return rules.some((r) => path === r || path.startsWith(`${r}/`));
}

/** The rules after the chosen files are left readable (`plain`) or encrypted again. `all` is every file in the app. */
export function plainRules(rules: readonly string[], all: readonly string[], picked: readonly string[], plain: boolean): string[] {
  const chosen = new Set(picked);
  if (!plain) {
    const out: string[] = [];
    for (const r of rules) {
      if (!picked.some((p) => isPlain(p, [r]))) out.push(r);
      // A folder with only some of its files chosen: the others stay readable, one by one.
      else for (const p of all) if (p !== r && isPlain(p, [r]) && !chosen.has(p)) out.push(p);
    }
    return [...new Set(out)];
  }
  const size = new Map<string, number>();
  const taken = new Map<string, number>();
  for (const p of all) size.set(dirOf(p), (size.get(dirOf(p)) ?? 0) + 1);
  for (const p of chosen) taken.set(dirOf(p), (taken.get(dirOf(p)) ?? 0) + 1);
  // A folder chosen whole becomes one rule for the folder.
  const added = picked.map((p) => (dirOf(p) && taken.get(dirOf(p)) === size.get(dirOf(p)) ? dirOf(p) : p));
  const merged = [...new Set([...rules, ...added])];
  const names = new Set(all);
  const folders = merged.filter((r) => !names.has(r));
  return merged.filter((r) => !folders.some((o) => o !== r && isPlain(r, [o])));
}

export function planFile(entry: Entry | undefined, file: Pick<VaultFile, "hash" | "sealed">): Step {
  if (!entry || entry.missing) return "new";
  // Switching encryption on or off counts as a change: the copy on the drive has to be rewritten.
  const same = (entry.hash === file.hash || !!entry.also?.includes(file.hash)) && !!entry.sealed === !!file.sealed;
  // A file the phone holds does not belong in the trash: the backup takes it back out.
  if (entry.trashedAt) return same ? "new" : "changed";
  return same ? "same" : "changed";
}

/** True for a fingerprint made from a file's data (md5), as picked files had before they were told apart by size and date. */
const isDataPrint = (hash: string) => /^[0-9a-f]{32}$/.test(hash);

/** The photo library's id inside a library photo's fingerprint ("<id>:<changed at>"). */
const assetOf = (hash: string) => hash.slice(0, Math.max(0, hash.lastIndexOf(":")));

/**
 * Whether a picture or video Android lists belongs to the gallery: it sits in the phone's camera, picture or video
 * folder (DCIM, Pictures, Movies) on the phone or a card. One in Documents, Download or an app's own folder is an
 * ordinary file, added with its folder. An address that names no storage folder is taken as it is.
 */
export function inGallery(uri: string): boolean {
  let path = uri.replace(/^file:\/\//, "");
  try {
    path = decodeURIComponent(path);
  } catch {}
  const at = /^\/storage\/(?:emulated\/\d+|[^/]+)\/(.*)$/.exec(path) ?? /^\/sdcard\/(.*)$/.exec(path);
  if (!at) return true;
  return /^(DCIM|Pictures|Movies)\//i.test(at[1]);
}

/** Where a photo goes when another photo already holds its name: "Photos/IMG_1 (3F2A91BC).HEIC". */
export function besidePath(path: string, assetId: string): string {
  const dot = path.lastIndexOf(".");
  const cut = dot > path.lastIndexOf("/") ? dot : path.length;
  return `${path.slice(0, cut)} (${assetId.replace(/[^A-Za-z0-9]/g, "").slice(0, 8)})${path.slice(cut)}`;
}

/**
 * Files a drive holds that this phone does not: added by another phone, or taken off this one with their backup kept.
 * Files in the drive's trash, and files this phone deleted that are on their way there, are left out.
 */
export function onDriveOnly(manifest: Manifest, held: ReadonlySet<string>, deleted: Readonly<Record<string, number>> = {}): string[] {
  return Object.keys(manifest)
    .filter((path) => {
      const entry = manifest[path];
      if (entry.trashedAt || held.has(path) || !newestCopy(path, entry)) return false;
      return !(path in deleted && dueForTrash(entry, deleted[path]));
    })
    .sort((a, b) => a.localeCompare(b));
}

/** Files this phone still holds that sit in the drive's trash, deleted from another phone, and that the person has not chosen to keep. */
export function deletedElsewhere(manifest: Manifest, held: ReadonlySet<string>, kept: ReadonlySet<string>): string[] {
  return Object.keys(manifest)
    .filter((path) => !!manifest[path].trashedAt && held.has(path) && !kept.has(path))
    .sort((a, b) => a.localeCompare(b));
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Older copies are plain files a person can browse: `_versions/<name>/2026-12-18 16.40.12 <name>`. */
export function versionPath(path: string, savedAt: number): string {
  const d = new Date(savedAt);
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
  return `${VERSIONS_DIR}/${path}/${stamp} ${baseName(path)}`;
}

/**
 * Thrown when a drive's list of files is there but can't be used: an empty file, or one cut off while it was being
 * saved. It is never read as "this drive holds nothing", which would make every file look new. The backed-up files
 * are untouched, and Recheck the drive can make the list again from them.
 */
export class RecordDamaged extends Error {}

const DAMAGED = "this drive's list of files is damaged. Open the drive and tap Recheck the drive to rebuild it";

/** The drive's list of files. Null (no list on the drive) is an empty one; text that is not a list throws `RecordDamaged`. */
export function parseManifest(text: string | null): Manifest {
  if (text === null) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new RecordDamaged(DAMAGED);
  }
  if (!parsed || typeof parsed !== "object") throw new RecordDamaged(DAMAGED);
  return parsed as Manifest;
}

/** Whether text read off a drive is a whole list of files, not an empty or cut-off one. */
export const isList = (text: string) => {
  try {
    const parsed: unknown = JSON.parse(text);
    return !!parsed && typeof parsed === "object";
  } catch {
    return false;
  }
};

/**
 * Reads the drive's list of files, falling back on the spare copy the drive keeps of it. The spare is used when the
 * list is damaged (empty, or cut off while being saved) or gone, so the trash and everything else the list says
 * survive. Any other failure, such as a key that does not open the list, is passed on: the spare is never a way round it.
 */
export async function readList(main: () => Promise<string | null>, spare: () => Promise<string | null>): Promise<string | null> {
  const backup = async () => {
    const text = await spare().catch(() => null);
    return text !== null && isList(text) ? text : null;
  };
  let text: string | null;
  try {
    text = await main();
    if (text !== null && !isList(text)) throw new RecordDamaged(DAMAGED);
  } catch (error) {
    if (!(error instanceof RecordDamaged)) throw error;
    const saved = await backup();
    if (saved === null) throw error;
    return saved;
  }
  return text ?? (await backup());
}

/**
 * Saves the drive's list of files, then its spare copy. The spare is only replaced once the list itself is safely
 * written, so a cable pulled during either write always leaves one whole list on the drive.
 */
export async function writeList(main: () => Promise<void>, spare: () => Promise<void>): Promise<void> {
  await main();
  await spare().catch(() => {});
}

/** One of the drive's two spare copies of its list: whether it reads as a whole list, and when it was last written. */
export type SpareCopy = { whole: boolean; at: number };

/** How long a spare copy is left alone after it was written before the other one may be replaced. */
export const SPARE_REST = 5 * 60_000;

const spareTurns = new Map<string, { slot: 0 | 1; at: number }>();

/**
 * Which of a drive's two spare copies a save replaces. A phone may still be holding the last writes in memory when
 * the cable is pulled, which leaves every file written in those moments empty. So while saves follow each other, the
 * same spare is replaced each time and the other is never touched: one whole list always sits on the drive at rest.
 * Only after a pause (`SPARE_REST`) is the choice made again: a missing or damaged spare first, otherwise the older one.
 */
export async function spareSlot(drive: string, now: number, look: () => Promise<readonly (SpareCopy | null)[]>): Promise<0 | 1> {
  const turn = spareTurns.get(drive);
  if (turn && now >= turn.at && now - turn.at < SPARE_REST) {
    turn.at = now;
    return turn.slot;
  }
  const [first, second] = await look();
  const slot = !first?.whole ? 0 : !second?.whole ? 1 : second.at < first.at ? 1 : 0;
  spareTurns.set(drive, { slot, at: now });
  return slot;
}

export type SyncResult = {
  manifest: Manifest;
  steps: Record<string, Step>;
  bytes: number;
  missing: string[];
  trashed: number;
  /** Photos found on the drive under another name: file id to the path the drive already holds them at. */
  moved: Record<string, string>;
  /** Paths the phone still holds that sit in the drive's trash, left untouched until the person chooses. */
  asked: string[];
  /** Files deleted for good because their time in the trash was up and the person chose automatic deleting. */
  purged: number;
  /** Files found under a new folder or name in the app whose copy the drive already holds: taken up in the record, not written again. */
  relocated: number;
  /** True when the person stopped the backup: the files after the one being written were left for next time. */
  stopped?: boolean;
};

/** How many same-sized files in the trash are read to see whether a renamed or re-dated file is one of them. */
const MOVE_LOOKS = 3;

/** "Docs/a.pdf" to "Docs/a (2).pdf", keeping the ending of an encrypted copy last. */
function numbered(path: string, n: number): string {
  const sealed = isSealedPath(path);
  const plain = sealed ? path.slice(0, -SEALED_SUFFIX.length) : path;
  const dot = plain.lastIndexOf(".");
  const cut = dot > plain.lastIndexOf("/") ? dot : plain.length;
  return `${plain.slice(0, cut)} (${n})${plain.slice(cut)}${sealed ? SEALED_SUFFIX : ""}`;
}

/** New files are recorded in batches; a changed file is recorded at once, because its old copy has just moved. */
const SAVE_EVERY = 25;

export async function syncToDrive(
  files: readonly VaultFile[],
  drive: Drive,
  options: { keep?: number; now?: () => number; onFile?: (file: VaultFile, step: Step) => void; onLook?: (file: VaultFile) => void; stop?: () => boolean; deleted?: Readonly<Record<string, number>>; untrash?: ReadonlySet<string> | "all"; hide?: Hide; newId?: () => string; purgeAfterDays?: number } = {},
): Promise<SyncResult> {
  const keep = keepOf(options.keep);
  const now = options.now ?? Date.now;
  const hide = options.hide ?? {};
  const newId = options.newId ?? randomId;
  const manifest = parseManifest(await drive.readText(MANIFEST_PATH));
  const steps: Record<string, Step> = {};
  const missing: string[] = [];
  const moved: Record<string, string> = {};
  const asked: string[] = [];
  // A file in the drive's trash that this phone still holds comes back out only where the person said so ("all": always).
  const untrash = options.untrash ?? "all";
  const waits = (path: string) => !!manifest[path]?.trashedAt && untrash !== "all" && !untrash.has(path);
  const byContent = new Map<string, string>();
  for (const [path, entry] of Object.entries(manifest)) if (entry.content) byContent.set(entry.content, path);
  let bytes = 0;
  let unsaved = 0;
  const save = async () => {
    unsaved = 0;
    await drive.writeText(MANIFEST_PATH, JSON.stringify(manifest));
  };

  // Older copies on the drive that the record lost track of are listed again before anything is decided.
  unsaved += await relist(drive, manifest);

  // Files deleted on the phone go into the trash: nothing on the drive is moved or removed, only dated.
  let trashed = 0;
  let purged = 0;
  const held = new Set(files.map(filePath));
  for (const [path, at] of Object.entries(options.deleted ?? {})) {
    const entry = manifest[path];
    if (held.has(path) || !entry || !dueForTrash(entry, at)) continue;
    manifest[path] = { ...entry, trashedAt: now() };
    trashed++;
  }
  if (trashed > 0 || unsaved > 0) await save();

  // Where each current copy sits on the drive, so one file is never written over another file's copy.
  const diskOf = new Map<string, string>();
  for (const [path, entry] of Object.entries(manifest)) if (!entry.missing) diskOf.set(entry.path ?? path, path);
  const takenByOther = (spot: string, key: string) => diskOf.has(spot) && diskOf.get(spot) !== key;
  // Files in the trash that this phone no longer holds, by size: where a file that moved in the app may have come from.
  const loose = new Map<number, string[]>();
  for (const [path, entry] of Object.entries(manifest)) {
    if (entry.trashedAt && !entry.missing && !held.has(path)) loose.set(entry.size, [...(loose.get(entry.size) ?? []), path]);
  }
  let relocated = 0;

  let stopped = false;
  try {
    for (const listed of files) {
      // Stopping is only looked at between two files, so a copy is never left half written on the drive.
      if (options.stop?.()) {
        stopped = true;
        break;
      }
      let file = listed;
      let key = filePath(file);
      let entry = manifest[key];
      let step = planFile(entry, file);
      // Deleted on another phone: neither taken back out of the trash nor written over until the person chooses.
      if (waits(key)) {
        asked.push(key);
        continue;
      }
      // The same data is already there, in the trash: it comes back out without being written again.
      if (entry?.trashedAt && !entry.missing && step === "new") {
        manifest[key] = { ...entry, trashedAt: undefined, restoredAt: now() };
        unsaved++;
        steps[file.id] = step;
        options.onFile?.(file, step);
        continue;
      }
      // Same data as last time: nothing is written.
      if (step === "same") {
        steps[file.id] = step;
        options.onFile?.(file, step);
        continue;
      }
      // Checked before the drive is touched, so one unreadable file never disturbs what is already backed up.
      if (drive.canRead && !(await drive.canRead(file.uri))) {
        missing.push(file.id);
        continue;
      }
      let content: string | undefined;
      // A file that was moved or renamed on the phone: the drive holds its data already, under the old place, which
      // has just gone to the trash. The record takes it up under the new place. Nothing is copied and nothing on the
      // drive is moved: the copy stays where it is and the record says where.
      if (!file.assetId && !entry) {
        let from: string | undefined;
        let looked = 0;
        for (const old of loose.get(file.size) ?? []) {
          const e = manifest[old];
          if (!e?.trashedAt || e.missing || held.has(old) || !!e.sealed !== !!file.sealed) continue;
          // The same name, size and date in another folder is the same file, as it is for a file that stayed put.
          let same = baseName(old) === baseName(key) && (e.hash === file.hash || !!e.also?.includes(file.hash));
          // Renamed, or carrying a new date: the data decides. Only a few same-sized files are read for it.
          if (!same && drive.fingerprint && looked++ < MOVE_LOOKS) {
            options.onLook?.(file);
            content ??= (await drive.fingerprint(file.uri)) ?? undefined;
            const known = e.content ?? (isDataPrint(e.hash) ? e.hash : drive.contentOf ? await drive.contentOf(e.path ?? old, !!e.sealed).catch(() => null) : null);
            same = !!content && known === content;
          }
          if (same) {
            from = old;
            break;
          }
        }
        if (from) {
          const e = manifest[from];
          const disk = e.path ?? from;
          const also = [e.hash, ...(e.also ?? [])].filter((h) => h && h !== file.hash).slice(0, 3);
          delete manifest[from];
          manifest[key] = { ...e, hash: file.hash, also, path: disk, trashedAt: undefined, restoredAt: now(), ...(content ? { content } : {}) };
          diskOf.set(disk, key);
          relocated++;
          steps[file.id] = "same";
          options.onFile?.(file, "same");
          if (++unsaved >= SAVE_EVERY) await save();
          continue;
        }
      }
      // A photo restored to the phone, or arriving from another one, has a new fingerprint but the same data:
      // the data decides, whichever drive it came back from and whatever it is called now.
      if (file.assetId && drive.fingerprint) {
        options.onLook?.(file);
        content = (await drive.fingerprint(file.uri)) ?? undefined;
        const fits = (e: Entry | undefined): e is Entry => !!e && !e.missing && !!e.sealed === !!file.sealed;
        let at: string | undefined;
        if (content && fits(entry)) {
          const known = entry.content ?? (drive.contentOf ? await drive.contentOf(entry.path ?? key, !!entry.sealed).catch(() => null) : null);
          if (known === content) at = key;
        }
        const other = content ? byContent.get(content) : undefined;
        if (!at && other && !held.has(other) && fits(manifest[other]) && !waits(other)) at = other;
        if (at && content) {
          const found = manifest[at];
          // The fingerprint it went by before is kept, so the phone it came from still skips it without reading the data.
          const also = [found.hash, ...(found.also ?? [])].filter((h) => h && h !== file.hash).slice(0, 3);
          manifest[at] = { ...found, hash: file.hash, size: found.hash ? found.size : file.size, also, content, trashedAt: undefined, restoredAt: found.trashedAt ? now() : found.restoredAt };
          byContent.set(content, at);
          if (at !== key) {
            moved[file.id] = at;
            held.add(at);
          }
          steps[file.id] = "same";
          options.onFile?.(file, "same");
          if (++unsaved >= SAVE_EVERY) await save();
          continue;
        }
        // Another photo that happens to carry the same name, such as one taken on another phone, is not a newer
        // version of this one: it gets a place of its own and the one on the drive is left alone.
        if (entry && !entry.missing && ![entry.hash, ...(entry.also ?? [])].some((h) => assetOf(h) === file.assetId)) {
          key = besidePath(key, file.assetId);
          moved[file.id] = key;
          held.add(key);
          file = { ...file, path: key, name: baseName(key) };
          entry = manifest[key];
          step = planFile(entry, file);
          if (waits(key)) {
            asked.push(key);
            continue;
          }
          if (step === "same") {
            steps[file.id] = step;
            options.onFile?.(file, step);
            continue;
          }
        }
      }
      // A file is told apart by its size and date, so a new date alone looks like a change. When the size is the same
      // the data decides: the same data is never written again, on this phone or on another that holds the same file.
      // An entry of a rebuilt list has no fingerprint, and carries the size of the encrypted copy rather than the file's:
      // for it the data decides whatever the size says, so rebuilding a drive's list never has its files written again.
      if (!file.assetId && step === "changed" && entry && !entry.missing && !!entry.sealed === !!file.sealed && (entry.size === file.size || !entry.hash) && drive.fingerprint) {
        options.onLook?.(file);
        content = (await drive.fingerprint(file.uri)) ?? undefined;
        // Copies written before this went by the fingerprint of their data.
        const known = entry.content ?? (isDataPrint(entry.hash) ? entry.hash : drive.contentOf ? await drive.contentOf(entry.path ?? key, !!entry.sealed).catch(() => null) : null);
        if (content && known === content) {
          const also = [entry.hash, ...(entry.also ?? [])].filter((h) => h && h !== file.hash).slice(0, 3);
          manifest[key] = { ...entry, hash: file.hash, size: file.size, also, content, trashedAt: undefined, restoredAt: entry.trashedAt ? now() : entry.restoredAt };
          steps[file.id] = "same";
          options.onFile?.(file, "same");
          if (++unsaved >= SAVE_EVERY) await save();
          continue;
        }
      }
      // With names hidden an encrypted copy goes under a meaningless name; the record and the copy itself say what it is.
      let path = file.sealed && hide.names ? hiddenPath(newId()) : diskName(file);
      const known = entry && !entry.missing ? (entry.path ?? key) : undefined;
      // Its place can still hold a file that moved in the app and stayed where it was on the drive: this one goes beside it.
      if (path !== known && takenByOther(path, key)) {
        for (let n = 2; ; n++) {
          const spot = numbered(path, n);
          if (!diskOf.has(spot) && !(drive.exists && (await drive.exists(spot)))) {
            path = spot;
            break;
          }
        }
      }
      // A file already sitting where this one goes, that the record does not account for, is never written over.
      let stray = false;
      let strayAt = path;
      if (drive.exists) {
        const spots = known ? (known !== path ? [path] : []) : [...new Set([path, ...(file.sealed ? [diskName(file)] : [])])];
        // A spot that holds another file's copy is that file's, not a stray.
        for (const spot of spots.filter((o) => !takenByOther(o, key))) {
          if (await drive.exists(spot)) {
            stray = true;
            strayAt = spot;
            break;
          }
        }
      }
      if (stray && !known && drive.fingerprint && drive.contentOf) {
        options.onLook?.(file);
        const mine = content ?? (await drive.fingerprint(file.uri)) ?? undefined;
        const there = mine ? await drive.contentOf(strayAt, !!file.sealed).catch(() => null) : null;
        if (mine && there === mine) {
          // The same data: the record takes it up again and nothing is written.
          manifest[key] = { hash: file.hash, size: file.size, syncedAt: now(), versions: entry?.versions ?? [], sealed: !!file.sealed, path: strayAt, ...(content ? { content } : {}) };
          diskOf.set(strayAt, key);
          if (content) byContent.set(content, key);
          steps[file.id] = "same";
          options.onFile?.(file, "same");
          if (++unsaved >= SAVE_EVERY) await save();
          continue;
        }
      }
      steps[file.id] = step;
      options.onFile?.(file, step);

      let versions = entry?.versions ?? [];
      if (known) {
        // The copy on the drive becomes an older version before the new data replaces it.
        // With dates hidden, the older copy of a hidden file gets a name that says nothing; its date is inside it.
        const older = hide.dates && isHiddenPath(known) ? `${VERSIONS_DIR}/${known}/${newId()}${SEALED_SUFFIX}` : versionPath(known, entry!.syncedAt);
        await drive.move(known, older);
        if (diskOf.get(known) === key) diskOf.delete(known);
        versions = [{ savedAt: entry!.syncedAt, hash: entry!.hash, size: entry!.size, path: older }, ...versions];
      }
      if (stray) {
        // Different data: what was there is kept as an older copy.
        const at = now();
        const aside = versionPath(strayAt, at);
        await drive.move(strayAt, aside);
        versions = [{ savedAt: at, hash: "", size: 0, path: aside }, ...versions];
      }
      for (const old of versions.slice(keep)) await drive.remove(old.path);
      versions = versions.slice(0, keep);
      await drive.copyIn(file.uri, path, file.sealed, file.sealed ? { path: key, at: now(), pad: !!hide.sizes } : undefined);
      bytes += file.size;
      manifest[key] = { hash: file.hash, size: file.size, syncedAt: now(), versions, sealed: !!file.sealed, path, ...(content ? { content } : {}) };
      if (content) byContent.set(content, key);
      diskOf.set(path, key);
      unsaved++;
      if (known || stray || unsaved >= SAVE_EVERY) await save();
    }
    // Automatic deleting: what has been in this drive's trash long enough, by the drive's own date, goes for good.
    // A file this phone still holds is never taken this way: it waits for the person's choice.
    if (options.purgeAfterDays && !stopped) {
      for (const [path, entry] of Object.entries(manifest)) {
        if (!entry.trashedAt || held.has(path) || !canPurge(entry, now(), options.purgeAfterDays)) continue;
        await erase(drive, manifest, path);
        purged++;
        unsaved++;
      }
    }
  } catch (error) {
    // An unplugged cable: record what did get written before giving up.
    if (unsaved > 0) await save().catch(() => {});
    throw error;
  }
  if (unsaved > 0) await save();
  return { manifest, steps, bytes, missing, trashed, moved, asked, purged, relocated, stopped };
}

/** Adds older copies found on the drive to the record in place. Returns how many; a drive that can't be listed adds none. */
async function relist(drive: Drive, manifest: Manifest): Promise<number> {
  if (!drive.listVersions) return 0;
  try {
    const listed = await drive.listVersions();
    const found = adoptVersions(manifest, listed, await aboutsFor(drive, manifest, listed));
    if (found.adopted > 0) Object.assign(manifest, found.manifest);
    return found.adopted;
  } catch {
    return 0;
  }
}

/** Takes files back out of a drive's trash. They stay on the drive as they were. */
export async function putBack(drive: Drive, paths: readonly string[], now = Date.now()): Promise<Manifest> {
  const manifest = parseManifest(await drive.readText(MANIFEST_PATH));
  for (const path of paths) {
    const entry = manifest[path];
    if (entry?.trashedAt) manifest[path] = { ...entry, trashedAt: undefined, restoredAt: now };
  }
  await drive.writeText(MANIFEST_PATH, JSON.stringify(manifest));
  return manifest;
}

/** Deletes one file from a drive for good: its current copy, every older copy on record, and its entry. */
async function erase(drive: Drive, manifest: Manifest, path: string): Promise<void> {
  const entry = manifest[path];
  if (!entry) return;
  for (const v of entry.versions) await drive.remove(v.path);
  await drive.remove(entry.path ?? path);
  delete manifest[path];
}

/**
 * Deletes files in a drive's trash for good, older copies included. One that has been there less than the chosen days,
 * by the date the drive itself holds, is refused and left alone unless the person asked to delete it early. A file that
 * is not in the trash is refused either way.
 */
export async function purgeTrash(
  drive: Drive,
  paths: readonly string[],
  now = Date.now(),
  days = TRASH_DAYS,
  early = false,
  // Called after each file is erased, so the screen can say how far it is.
  step?: (removed: number) => void | Promise<void>,
): Promise<{ manifest: Manifest; removed: number; refused: number }> {
  const manifest = parseManifest(await drive.readText(MANIFEST_PATH));
  let removed = 0;
  let refused = 0;
  // Deleting for good takes every older copy that is really on the drive, listed or not.
  await relist(drive, manifest);
  try {
    for (const path of paths) {
      const entry = manifest[path];
      if (!entry) continue;
      if (!entry.trashedAt || (!early && !canPurge(entry, now, days))) {
        refused++;
        continue;
      }
      await erase(drive, manifest, path);
      removed++;
      await step?.(removed);
    }
  } finally {
    if (removed > 0) await drive.writeText(MANIFEST_PATH, JSON.stringify(manifest));
  }
  return { manifest, removed, refused };
}

/**
 * Compares the record with what is really on the drive. A file deleted there by hand is marked to be written again on the
 * next backup; everything still there is left alone and stays skipped.
 */
export async function recheck(manifest: Manifest, exists: (path: string) => Promise<boolean>): Promise<{ manifest: Manifest; gone: number }> {
  const out: Manifest = {};
  let gone = 0;
  for (const [key, entry] of Object.entries(manifest)) {
    const versions: Version[] = [];
    for (const v of entry.versions) if (await exists(v.path)) versions.push(v);
    const here = await exists(entry.path ?? key);
    // A file in the trash is not written again, so it is not counted as missing.
    if (!here && !entry.trashedAt) gone++;
    if (here) out[key] = { ...entry, versions, missing: undefined };
    else if (versions.length > 0) out[key] = { ...entry, versions, missing: true };
  }
  return { manifest: out, gone };
}

/** The newest copy of a file that is really on the drive: its latest, or its newest older copy when the latest is gone. */
export function newestCopy(key: string, entry: Entry): { path: string; sealed: boolean; savedAt: number } | null {
  if (!entry.missing) return { path: entry.path ?? key, sealed: !!entry.sealed, savedAt: entry.syncedAt };
  const v = entry.versions[0];
  return v ? { path: v.path, sealed: isSealedPath(v.path), savedAt: v.savedAt } : null;
}

const STAMP = /^(\d{4})-(\d\d)-(\d\d) (\d\d)\.(\d\d)\.(\d\d) /;

/**
 * The drive is the record: an older copy that sits in the drive's `_versions` folder but that the record lost track of
 * is listed again under its file, newest first. Nothing on the drive is touched. An older copy of a file the record
 * no longer knows gets its file back in the record, marked as having no latest copy, so it can still be opened and restored.
 * An encrypted file the record does not know is listed too, since only the app can open it; readable files that are not
 * in the record are left alone, because they may not be the app's.
 */
export function adoptVersions(
  manifest: Manifest,
  found: readonly { path: string; size: number; at?: number }[],
  abouts: Readonly<Record<string, { path?: string; at?: number }>> = {},
): { manifest: Manifest; adopted: number } {
  const out: Manifest = { ...manifest };
  let adopted = 0;
  // What the record already accounts for, by where it sits on the drive.
  const byDisk = new Map<string, string>();
  const listed = new Set<string>();
  for (const [key, entry] of Object.entries(out)) {
    byDisk.set(entry.path ?? key, key);
    for (const v of entry.versions) listed.add(v.path);
  }
  for (const { path, size, at } of found) {
    if (path.startsWith(`${VERSIONS_DIR}/`) || !isSealedPath(path) || byDisk.has(path)) continue;
    // A copy under a hidden name says inside itself what it is.
    const key = abouts[path]?.path ?? unsealedPath(path);
    // A copy under a hidden name that does not say what it is (empty, cut short, another key) can't be listed as a file.
    if (out[key] || isHiddenPath(key)) continue;
    out[key] = { hash: "", size, syncedAt: abouts[path]?.at ?? at ?? 0, versions: [], sealed: true, path };
    byDisk.set(path, key);
    adopted++;
  }
  for (const { path, size } of found) {
    if (!path.startsWith(`${VERSIONS_DIR}/`) || listed.has(path)) continue;
    const rest = path.slice(VERSIONS_DIR.length + 1);
    const cut = rest.lastIndexOf("/");
    const stamp = cut > 0 ? STAMP.exec(rest.slice(cut + 1)) : null;
    const about = abouts[path];
    // An older copy is dated by its name, or, when dates are hidden, by what it says inside itself.
    if (cut <= 0 || (!stamp && !(about?.path && about.at))) continue;
    const disk = rest.slice(0, cut);
    const key = about?.path ?? byDisk.get(disk) ?? unsealedPath(disk);
    if (isHiddenPath(key)) continue;
    const entry: Entry = out[key] ?? { hash: "", size: 0, syncedAt: 0, versions: [], sealed: isSealedPath(disk), path: disk, missing: true };
    if (entry.versions.some((v) => v.path === path)) continue;
    let savedAt = about?.at ?? 0;
    if (stamp) {
      const [y, mo, d, h, mi, s] = stamp.slice(1).map(Number);
      savedAt = new Date(y, mo - 1, d, h, mi, s).getTime();
    }
    const version: Version = { savedAt, hash: "", size, path };
    out[key] = { ...entry, versions: [...entry.versions, version].sort((a, b) => b.savedAt - a.savedAt) };
    adopted++;
  }
  return { manifest: out, adopted };
}

/** Asks each hidden copy the record does not account for what it is. Only those are opened, so a normal backup opens none. */
export async function aboutsFor(
  drive: Drive,
  manifest: Manifest,
  found: readonly { path: string }[],
  unread?: Unread,
): Promise<Record<string, { path?: string; at?: number }>> {
  const out: Record<string, { path?: string; at?: number }> = {};
  if (!drive.aboutOf) return out;
  const known = new Set<string>();
  for (const [key, entry] of Object.entries(manifest)) {
    known.add(entry.path ?? key);
    for (const v of entry.versions) known.add(v.path);
  }
  for (const { path } of found) {
    if (known.has(path) || !isSealedPath(path)) continue;
    if (!isHiddenPath(path) && !path.startsWith(`${VERSIONS_DIR}/${HIDDEN_DIR}/`)) continue;
    try {
      const about = await drive.aboutOf(path);
      if (about?.path) out[path] = about;
      else unread?.damaged.push(path);
    } catch (error) {
      (error instanceof WrongKey ? unread?.key : unread?.damaged)?.push(path);
    }
  }
  return out;
}

/** Hidden copies that would not say what they are: refused by the phone's key, or empty, cut short or unreadable. */
export type Unread = { key: string[]; damaged: string[] };

/**
 * Whether a rebuild of the drive's list must stop for the key. Only when the key opened none of the hidden copies and
 * was refused by at least one: a key that opened any of them is the drive's key, and the copies it could not read are
 * damaged ones, left out of the list so the next backup writes those files again.
 */
export const keyRefused = (opened: number, unread: Unread) => opened === 0 && unread.key.length > 0;

/** A drive that lives in memory: the practice drive, and the tests. */
export function memoryDrive(seed?: Manifest, delayMs = 0): Drive & { files: Map<string, string>; wraps: Map<string, Wrap> } {
  const files = new Map<string, string>();
  // What each encrypted copy says about itself; it travels with the copy when it is moved.
  const wraps = new Map<string, Wrap>();
  if (seed) {
    files.set(MANIFEST_PATH, JSON.stringify(seed));
    for (const [name, entry] of Object.entries(seed)) {
      files.set(entry.path ?? name, entry.hash);
      for (const v of entry.versions) files.set(v.path, v.hash);
    }
  }
  const wait = () => (delayMs ? new Promise<void>((r) => setTimeout(r, delayMs)) : Promise.resolve());
  return {
    files,
    wraps,
    aboutOf: async (path) => wraps.get(path) ?? null,
    readText: async (path) => files.get(path) ?? null,
    writeText: async (path, text) => void files.set(path, text),
    copyIn: async (localUri, path, _sealed, wrap) => {
      await wait();
      files.set(path, localUri);
      if (wrap) wraps.set(path, wrap);
      else wraps.delete(path);
    },
    move: async (from, to) => {
      const content = files.get(from);
      if (content === undefined) return;
      files.delete(from);
      files.set(to, content);
      const wrap = wraps.get(from);
      wraps.delete(from);
      if (wrap) wraps.set(to, wrap);
    },
    remove: async (path) => void files.delete(path),
    exists: async (path) => files.has(path),
    listVersions: async () => [...files.keys()].filter((p) => p.startsWith(`${VERSIONS_DIR}/`)).map((path) => ({ path, size: 0 })),
    listAll: async () => [...files.keys()].filter((p) => p !== MANIFEST_PATH && p !== "_flashkeep.settings.json" && !p.startsWith("_flashkeep.spare.")).map((path) => ({ path, size: 0 })),
    fingerprint: async (localUri) => localUri,
    contentOf: async (path) => files.get(path) ?? null,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1000;
  let i = 0;
  while (value >= 1000 && i < units.length - 1) {
    value /= 1000;
    i++;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, "")} ${units[i]}`;
}

/** How many backups the history keeps for each drive. */
export const LOG_PER_DRIVE = 10;

/**
 * The backup history, newest first, cut to the last LOG_PER_DRIVE backups of each drive: a drive backed up often
 * never pushes another drive's backups out.
 */
export function trimLog<T extends { driveId?: string; drive?: string }>(log: readonly T[], perDrive = LOG_PER_DRIVE): T[] {
  const seen = new Map<string, number>();
  return log.filter((run) => {
    const key = run.driveId ?? run.drive ?? "";
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n <= perDrive;
  });
}

/** Puts cleared history back (Undo): newest first again, and still no more than the last backups of each drive. */
export function mergeLog<T extends { at: number; driveId?: string; drive?: string }>(log: readonly T[], back: readonly T[], perDrive = LOG_PER_DRIVE): T[] {
  return trimLog([...log, ...back].sort((a, b) => b.at - a.at), perDrive);
}

/** Where a file brought back off a drive goes on the phone. */
export type Home = "library" | "source" | "folder" | "app" | "blocked";

const MEDIA = /\.(jpe?g|png|heic|heif|gif|webp|tiff?|raw|dng|mov|mp4|m4v)$/i;

/**
 * A file brought back off a drive is never kept inside the app when it can live somewhere else:
 * - a photo or video from the photo library goes back into the library, when the app may add to it;
 * - a file from a folder the app can still open goes back into that folder ("source");
 * - a file from a folder the app has lost its way into waits until that folder is chosen again ("blocked"),
 *   so one folder's files are never split over two places;
 * - anything else goes into a folder the person chooses ("folder");
 * - only a file with no folder, on a phone that forgets a chosen folder when the app closes, is held in the app.
 */
export function homeFor(path: string, at: { library: boolean; keepsAccess: boolean; source?: "open" | "closed" }): Home {
  if (at.library && /^Photos\/[^/]+$/.test(path) && MEDIA.test(path)) return "library";
  if (!path.includes("/")) return at.keepsAccess ? "folder" : "app";
  if (at.source === "open") return "source";
  if (at.source === "closed") return "blocked";
  return "folder";
}
