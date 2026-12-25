import { keepOf, TRASH_CHOICES } from "./sync";

/**
 * The settings that change what a backup does to a drive. Each drive carries its own copy in SETTINGS_PATH,
 * so any number of phones sharing the drive can be set alike. A phone remembers, per drive, what it last agreed
 * with that drive: that tells a change made on this phone from a change another phone made.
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
 * `ask`: settings the drive holds differently and this phone did not change itself, so the person decides.
 * `write`: the drive's copy has to be written (it has none, lacks a setting, or this phone changed one on purpose).
 * A setting that is the same on both is left alone.
 */
export function settle(mine: DriveSettings, theirs: Partial<DriveSettings> | null, agreed?: Partial<DriveSettings> | null): { ask: SettingName[]; write: boolean } {
  if (!theirs) return { ask: [], write: true };
  const ask: SettingName[] = [];
  let write = false;
  for (const k of SETTING_NAMES) {
    if (theirs[k] === undefined) write = true;
    else if (same(mine[k], theirs[k])) continue;
    // The drive still says what this phone last agreed with it, so the difference is this phone's own change.
    else if (agreed && agreed[k] !== undefined && same(agreed[k], theirs[k])) write = true;
    else ask.push(k);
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
