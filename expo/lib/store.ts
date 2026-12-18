import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import * as device from "./device";
import {
  DEFAULT_KEEP,
  memoryDrive,
  planFile,
  syncToDrive,
  versionPath,
  type Drive,
  type Manifest,
  type Step,
  type VaultFile,
} from "./sync";

export type DriveLink = {
  id: string;
  name: string;
  /** folder: a real folder on the DAS. practice: a stand-in where nothing is written. */
  kind: "folder" | "practice";
  uri: string;
  manifest: Manifest;
  lastSyncAt?: number;
};

export type Run = { at: number; written: number; updated: number; skipped: number; failed?: "drive" | "encryption" };

export type State = {
  files: VaultFile[];
  drives: DriveLink[];
  log: Run[];
  keep: number;
  /** Copies on the drives are locked with the phone's key. */
  encrypt: boolean;
  /** True while the app still shows its example files and drive. */
  example: boolean;
  sync: { name: string; done: number; total: number } | null;
  lastRun: Run | null;
};

const KEY = "baykeep/v1";
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function examples(): Pick<State, "files" | "drives" | "log"> {
  const now = Date.now();
  const H = 3600000;
  const D = 24 * H;
  const f = (name: string, kind: VaultFile["kind"], size: number, hash: string, ago: number): VaultFile => ({
    id: `ex-${name}`, name, kind, size, hash, uri: "", addedAt: now - ago, updatedAt: now - ago,
  });
  const files = [
    f("Mariama graduation.mov", "photo", 212_400_000, "a91f", 40 * 60000),
    f("IMG_4830.HEIC", "photo", 3_100_000, "c07b", 55 * 60000),
    f("Lease agreement 2026.pdf", "file", 418_000, "5e2d", 2 * H),
    f("Household budget.xlsx", "file", 86_000, "77a0", 2 * D),
    f("IMG_4822.HEIC", "photo", 2_900_000, "19cd", 3 * D),
    f("IMG_4821.HEIC", "photo", 3_200_000, "b3e4", 3 * D),
    f("Tax return 2025.pdf", "file", 1_100_000, "d410", 9 * D),
    f("Passport scan.pdf", "file", 640_000, "08fa", 16 * D),
    f("Fouta trip notes.docx", "file", 52_000, "6c31", 23 * D),
  ];
  const versions = (name: string, times: number[], size: number) =>
    times.map((ago, i) => ({ savedAt: now - ago, hash: `old${i}`, size: size - i * 900, path: versionPath(name, now - ago) }));
  const manifest: Manifest = {
    "Lease agreement 2026.pdf": { hash: "old-lease", size: 402_000, syncedAt: now - 6 * D, versions: versions("Lease agreement 2026.pdf", [12 * D], 398_000) },
    "Household budget.xlsx": { hash: "77a0", size: 86_000, syncedAt: now - 2 * D, versions: versions("Household budget.xlsx", [6 * D, 12 * D, 19 * D, 27 * D], 84_000) },
    "IMG_4822.HEIC": { hash: "19cd", size: 2_900_000, syncedAt: now - 2 * D, versions: [] },
    "IMG_4821.HEIC": { hash: "b3e4", size: 3_200_000, syncedAt: now - 2 * D, versions: [] },
    "Tax return 2025.pdf": { hash: "d410", size: 1_100_000, syncedAt: now - 6 * D, versions: [] },
    "Passport scan.pdf": { hash: "08fa", size: 640_000, syncedAt: now - 12 * D, versions: [] },
    "Fouta trip notes.docx": { hash: "6c31", size: 52_000, syncedAt: now - 19 * D, versions: [] },
  };
  for (const [name, entry] of Object.entries(manifest)) {
    entry.sealed = true;
    entry.path = `${name}.baykeep`;
  }
  // The hard drive was last plugged in a week ago, so it is a few files behind.
  const { "IMG_4822.HEIC": _a, "IMG_4821.HEIC": _b, ...older } = manifest;
  return {
    files,
    drives: [
      { id: "ex-drive-a", name: "Flash drive A", kind: "practice", uri: "", manifest, lastSyncAt: now - 2 * D },
      { id: "ex-drive-b", name: "Flash drive B", kind: "practice", uri: "", manifest, lastSyncAt: now - 2 * D },
      { id: "ex-drive-c", name: "Hard drive", kind: "practice", uri: "", manifest: older, lastSyncAt: now - 6 * D },
    ],
    log: [
      { at: now - 2 * D, written: 2, updated: 1, skipped: 4 },
      { at: now - 6 * D, written: 1, updated: 1, skipped: 3 },
      { at: now - 12 * D, written: 1, updated: 1, skipped: 2 },
      { at: now - 19 * D, written: 2, updated: 0, skipped: 1 },
    ],
  };
}

let state: State = {
  ...examples(),
  keep: DEFAULT_KEEP,
  encrypt: true,
  example: true,
  sync: null,
  lastRun: null,
};

const listeners = new Set<() => void>();
let hydrated = false;

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  if (!hydrated) return;
  const { sync: _sync, lastRun: _lastRun, ...saved } = state;
  AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => {});
}

AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (raw) state = { ...state, ...JSON.parse(raw), sync: null, lastRun: null };
  })
  .catch(() => {})
  .finally(() => {
    hydrated = true;
    listeners.forEach((l) => l());
  });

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
  return d.kind === "practice" || device.driveReachable(d.uri);
}

export function stepOn(file: VaultFile, drive: DriveLink, encrypt: boolean): Step {
  return planFile(drive.manifest[file.name], { hash: file.hash, sealed: encrypt });
}

/** How many files a drive still needs. */
export function behind(s: Pick<State, "files" | "encrypt">, drive: DriveLink): number {
  return s.files.filter((f) => stepOn(f, drive, s.encrypt) !== "same").length;
}

/** What a sync to these drives would do with a file: the most work any of them needs. */
export function fileStep(file: VaultFile, drives: readonly DriveLink[], encrypt: boolean): Step {
  const steps = drives.map((d) => stepOn(file, d, encrypt));
  if (steps.length === 0 || steps.includes("new")) return "new";
  return steps.includes("changed") ? "changed" : "same";
}

function dropExamples(): Partial<State> {
  return state.example ? { files: [], drives: [], log: [], example: false, lastRun: null } : {};
}

export function clearExamples() {
  set(dropExamples());
}

export async function addPicked(picked: device.Picked[]) {
  const base = { ...state, ...dropExamples() };
  const files = [...base.files];
  const counts = { added: 0, changed: 0, unchanged: 0 };
  for (const p of picked) {
    const at = files.findIndex((f) => f.name === p.name);
    if (at >= 0 && files[at].hash === p.hash) {
      counts.unchanged++;
      continue;
    }
    const uri = await device.keepLocal(p);
    const now = Date.now();
    if (at >= 0) {
      files.splice(at, 1);
      files.unshift({ ...base.files[at], size: p.size, hash: p.hash, uri, updatedAt: now });
      counts.changed++;
    } else {
      files.unshift({ id: uid(), name: p.name, kind: p.kind, size: p.size, hash: p.hash, uri, addedAt: now, updatedAt: now });
      counts.added++;
    }
  }
  set({ ...dropExamples(), files });
  return counts;
}

/** Takes a file out of the app; copies already on the DAS stay there. Returns a way to put it back. */
export function removeFile(id: string): () => void {
  const at = state.files.findIndex((f) => f.id === id);
  if (at < 0) return () => {};
  const file = state.files[at];
  set({ files: state.files.filter((f) => f.id !== id) });
  // The phone's copy is deleted a little later, so Undo still has it.
  const timer = setTimeout(() => device.forgetLocal(file.name), 8000);
  return () => {
    clearTimeout(timer);
    const files = [...state.files];
    files.splice(Math.min(at, files.length), 0, file);
    set({ files });
  };
}

/** Lets the person choose a folder on the DAS. `replace` re-links a drive that is no longer reachable. */
export async function chooseDrive(replace?: string): Promise<boolean> {
  let link: DriveLink;
  if (device.foldersAvailable) {
    const picked = await device.pickDrive();
    if (!picked) return false;
    link = { id: uid(), name: picked.name, kind: "folder", uri: picked.uri, manifest: {} };
  } else {
    link = { id: uid(), name: "Practice drive", kind: "practice", uri: "", manifest: {} };
  }
  const drives = (state.example ? [] : state.drives).slice();
  const at = replace ? drives.findIndex((d) => d.id === replace) : -1;
  if (at >= 0) drives[at] = { ...drives[at], uri: link.uri, name: link.name };
  else drives.push(link);
  set({ ...dropExamples(), drives });
  return true;
}

export function removeDrive(id: string): () => void {
  const before = state.drives;
  set({ drives: before.filter((d) => d.id !== id) });
  return () => set({ drives: before });
}

export function setKeep(keep: number) {
  set({ keep });
}

export function setEncrypt(encrypt: boolean) {
  set({ encrypt });
}

export async function runSync(): Promise<Run | null> {
  if (state.sync) return null;
  const targets = state.drives.filter(driveOnline);
  if (targets.length === 0) return null;
  const encrypt = state.encrypt;
  const files = state.files.map((f) => ({ ...f, sealed: encrypt, uri: f.uri ? device.localUri(f.name, f.uri) : "" }));
  const total = targets.reduce((n, d) => n + files.filter((f) => planFile(d.manifest[f.name], f) !== "same").length, 0);
  const rank: Record<Step, number> = { same: 0, changed: 1, new: 2 };
  const worst: Record<string, Step> = {};
  let done = 0;
  let failed: Run["failed"];
  set({ sync: { name: "", done: 0, total } });

  let key: device.Key | null = null;
  const real = targets.some((t) => t.kind === "folder");
  if (encrypt && real) {
    key = await device.encryptionKey().catch(() => null);
    if (!key) failed = "encryption";
  }

  if (!failed) {
    for (const target of targets) {
      try {
        const drive: Drive = target.kind === "folder" ? device.openDrive(target.uri, key) : memoryDrive(target.manifest, 450);
        const result = await syncToDrive(files, drive, {
          keep: state.keep,
          onFile: (file, step) => {
            if (!worst[file.id] || rank[step] > rank[worst[file.id]]) worst[file.id] = step;
            if (step !== "same") set({ sync: { name: file.name, done: done++, total } });
          },
        });
        set({
          drives: state.drives.map((d) => (d.id === target.id ? { ...d, manifest: result.manifest, lastSyncAt: Date.now() } : d)),
        });
      } catch {
        failed = "drive";
      }
    }
  }

  const steps = Object.values(worst);
  const run: Run = {
    at: Date.now(),
    written: steps.filter((s) => s === "new").length,
    updated: steps.filter((s) => s === "changed").length,
    skipped: steps.filter((s) => s === "same").length,
    failed,
  };
  set({ sync: null, lastRun: run, log: [run, ...state.log].slice(0, 30) });
  return run;
}

export function runSummary(run: Run): string {
  if (run.failed === "encryption") return "Nothing was written: encryption isn't available in this version of the app yet.";
  const parts = [
    run.written ? `${run.written} new` : "",
    run.updated ? `${run.updated} changed` : "",
    run.skipped ? `${run.skipped} unchanged and skipped` : "",
  ].filter(Boolean);
  const text = parts.length ? parts.join(", ") : "Nothing to write";
  return run.failed ? `A drive stopped responding. ${text}.` : `${text}.`;
}
