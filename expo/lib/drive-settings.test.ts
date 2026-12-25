import { expect, test } from "bun:test";

import { adopt, parseSettings, settingLines, settle, type DriveSettings } from "./drive-settings";

const base: DriveSettings = { encrypt: true, plain: [], keep: 10, trashDays: 90, trashAuto: false, hideNames: false, hideSizes: false, hideDates: false };
/** What a phone leaves on the drive, read back as another phone would read it. */
const onDrive = (s: DriveSettings) => parseSettings(JSON.stringify(s))!;

test("settings that are the same on the phone and the drive are left alone", () => {
  expect(settle(base, onDrive(base), null)).toEqual({ ask: [], write: false });
});

test("a drive with no settings yet takes this phone's without asking", () => {
  expect(settle(base, null, null)).toEqual({ ask: [], write: true });
});

test("a phone joining a drive is asked only about the settings that differ", () => {
  const phone = { ...base, keep: 3, trashDays: 30 };
  const q = settle(phone, onDrive(base), null);
  expect(q.ask).toEqual(["keep", "trashDays"]);
  expect(settingLines(q.ask, phone, onDrive(base))).toEqual([
    "Older versions kept: the drive has 10, this phone has 3",
    "Trash: the drive has 90 days, this phone has 30 days",
  ]);
});

test("adopting takes the drive's value for the differing settings and nothing else", () => {
  const phone = { ...base, keep: 3, hideNames: true };
  const drive = onDrive({ ...base, keep: 7, hideNames: true });
  expect(adopt(phone, drive, settle(phone, drive, null).ask)).toEqual({ ...base, keep: 7, hideNames: true });
});

test("a setting changed on this phone goes to the drive without a question", () => {
  const agreed = onDrive(base);
  expect(settle({ ...base, keep: 5 }, onDrive(base), agreed)).toEqual({ ask: [], write: true });
});

test("a setting another phone changed is asked about, and this phone's own change still goes through", () => {
  const agreed = onDrive(base);
  const drive = onDrive({ ...base, encrypt: false });
  expect(settle({ ...base, keep: 5 }, drive, agreed)).toEqual({ ask: ["encrypt"], write: true });
  // Taking the drive's answer for what was asked keeps this phone's own change.
  expect(adopt({ ...base, keep: 5 }, drive, ["encrypt"])).toEqual({ ...base, keep: 5, encrypt: false });
});

test("three phones on one drive end up with the same settings", () => {
  let drive: Partial<DriveSettings> | null = null;
  const phones = [{ ...base, keep: 10 }, { ...base, keep: 4 }, { ...base, keep: 7, trashAuto: true }];
  const agreed: (Partial<DriveSettings> | null)[] = [null, null, null];
  // Each phone backs up in turn and chooses the drive's settings when asked.
  const backUp = (i: number) => {
    const q = settle(phones[i], drive, agreed[i]);
    if (q.ask.length) phones[i] = adopt(phones[i], drive!, q.ask);
    if (q.ask.length || q.write) drive = onDrive(phones[i]);
    agreed[i] = onDrive(phones[i]);
    return q.ask;
  };
  expect(backUp(0)).toEqual([]);
  expect(backUp(1)).toEqual(["keep"]);
  expect(backUp(2)).toEqual(["keep", "trashAuto"]);
  expect(phones).toEqual([base, base, base]);
  // The first phone changes a setting on purpose: it is not asked, and the other two are asked at their next backup.
  phones[0] = { ...base, trashDays: 60 };
  expect(backUp(0)).toEqual([]);
  expect(backUp(1)).toEqual(["trashDays"]);
  expect(backUp(2)).toEqual(["trashDays"]);
  expect(phones.every((p) => p.trashDays === 60)).toBe(true);
  expect(backUp(0)).toEqual([]);
});

test("a drive's settings written by an app that knows fewer settings cause no question", () => {
  const drive = parseSettings(JSON.stringify({ keep: 10, somethingNewer: 1 }))!;
  expect(settle(base, drive, null)).toEqual({ ask: [], write: true });
  expect(parseSettings("not json")).toBeNull();
});
