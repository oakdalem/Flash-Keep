import { keepOf, TRASH_CHOICES } from "./sync";

/**
 * The settings that change what a backup does to a drive. Each drive carries its own copy in SETTINGS_PATH,
 * so any number of phones sharing the drive can be set alike. Any difference is put to the person, whichever side changed.
 */
export const SETTINGS_PATH = "_flashkeep.settings.json";

export type DriveSettings = {
  encrypt: boolean;
  /** Files and folders left unencrypted, sorted. */
  plain: string[];
  keep: number;
  trashDays: number;
  trashAuto: boolean;
  hideNames: boolean;
  hideSizes: boolean;
  hideDates: boolean;
};
export type SettingName = keyof DriveSettings;
export const SETTING_NAMES: SettingName[] = ["encrypt", "plain", "keep", "trashDays", "trashAuto", "hideNames", "hideSizes", "hideDates"];

const same = (a: unknown, b: unknown) => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => x === b[i]) : a === b);

/**
 * The name a drive goes by in its own settings file (`drive`), or null when it has none. Two drives can sit at the
 * same address on a phone (same volume and folder names), so the address alone does not say which one is plugged in.
 */
export function markOf(text: string | null): string | null {
  try {
    const raw = text ? JSON.parse(text) : null;
    return raw && typeof raw === "object" && typeof raw.drive === "string" && raw.drive ? raw.drive : null;
  } catch {
    return null;
  }
}

/**
 * The short id a drive is shown by ("7K2M-9QXD"), made from the name saved on the drive itself, so every phone
 * shows the same id for a drive and two drives never share one. Empty for a drive that has no name yet.
 */
export function driveCode(mark: string | undefined | null): string {
  const tail = (mark ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(-8);
  return tail.length === 8 ? `${tail.slice(0, 4)}-${tail.slice(4)}` : tail;
}

/** The settings file's text with the drive's own name in it, everything else it says kept. */
export function withMark(text: string | null, mark: string): string {
  let raw: unknown = null;
  try {
    raw = text ? JSON.parse(text) : null;
  } catch {}
  return JSON.stringify({ ...(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}), drive: mark });
}

/**
 * Whether the drive plugged in at an address is the one a phone knows by `mark`. A drive that carries no name is not it:
 * letting it pass once put one drive's name on another drive at the same address. It is chosen again to get its own.
 */
export const isDrive = (mark: string | undefined, text: string | null) => !mark || markOf(text) === mark;

/**
 * Whether choosing a drive again for a row has to be asked about: the row knows its drive by an id, and the drive picked
 * is blank ("blank") or carries an id no row has ("other"). Null when nothing is asked: the row has no id yet, the drive
 * is the row's own, or it is a drive another row already knows, which goes to that row.
 */
export function relinkDoubt(rowMark: string | undefined, driveMark: string | undefined, known: readonly (string | undefined)[]): "blank" | "other" | null {
  if (!rowMark || driveMark === rowMark) return null;
  if (!driveMark) return "blank";
  return known.includes(driveMark) ? null : "other";
}

/** What a drive says. Null when it says nothing; a setting it does not mention, or gets wrong, is left out. */
export function parseSettings(text: string | null): Partial<DriveSettings> | null {
  if (!text) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Partial<DriveSettings> = {};
  for (const k of ["encrypt", "trashAuto", "hideNames", "hideSizes", "hideDates"] as const) {
    const v = raw[k];
    if (typeof v === "boolean") out[k] = v;
  }
  if (typeof raw.keep === "number" && Number.isFinite(raw.keep)) out.keep = keepOf(raw.keep);
  if (typeof raw.trashDays === "number" && TRASH_CHOICES.includes(raw.trashDays)) out.trashDays = raw.trashDays;
  if (Array.isArray(raw.plain)) out.plain = raw.plain.filter((s): s is string => typeof s === "string").sort();
  return out;
}

/**
 * Compares this phone's settings with the drive's, setting by setting.
 * `ask`: settings the drive holds differently, whether this phone or another one changed them, so the person decides.
 * `write`: the drive's copy has to be written (it has none, or lacks a setting).
 * A setting that is the same on both is left alone.
 */
export function settle(mine: DriveSettings, theirs: Partial<DriveSettings> | null): { ask: SettingName[]; write: boolean } {
  if (!theirs) return { ask: [], write: true };
  const ask: SettingName[] = [];
  let write = false;
  for (const k of SETTING_NAMES) {
    if (theirs[k] === undefined) write = true;
    else if (!same(mine[k], theirs[k])) ask.push(k);
  }
  return { ask, write };
}

/** This phone's settings with the drive's value taken for each named setting. */
export function adopt(mine: DriveSettings, theirs: Partial<DriveSettings>, names: readonly SettingName[]): DriveSettings {
  const out: Record<string, unknown> = { ...mine };
  for (const k of names) if (theirs[k] !== undefined) out[k] = theirs[k];
  return out as DriveSettings;
}

const onOff = (v: unknown) => (v ? "on" : "off");
const items = (v: unknown) => {
  const n = Array.isArray(v) ? v.length : 0;
  return n === 0 ? "nothing" : n === 1 ? "1 item" : `${n} items`;
};

/** One readable line per setting that differs, for the question the person is asked. */
export function settingLines(names: readonly SettingName[], mine: DriveSettings, theirs: Partial<DriveSettings>): string[] {
  const line = (label: string, drive: string, phone: string) => `${label}: the drive has ${drive}, this phone has ${phone}`;
  return names.map((k) => {
    switch (k) {
      case "encrypt":
        return line("Encrypt backups", onOff(theirs.encrypt), onOff(mine.encrypt));
      case "plain":
        return line("Left unencrypted", items(theirs.plain), items(mine.plain));
      case "keep":
        return line("Older versions kept", String(theirs.keep), String(mine.keep));
      case "trashDays":
        return line("Trash", `${theirs.trashDays} days`, `${mine.trashDays} days`);
      case "trashAuto":
        return line("Delete automatically", onOff(theirs.trashAuto), onOff(mine.trashAuto));
      case "hideNames":
        return line("Hide file names", onOff(theirs.hideNames), onOff(mine.hideNames));
      case "hideSizes":
        return line("Hide file sizes", onOff(theirs.hideSizes), onOff(mine.hideSizes));
      default:
        return line("Hide dates", onOff(theirs.hideDates), onOff(mine.hideDates));
    }
  });
}
