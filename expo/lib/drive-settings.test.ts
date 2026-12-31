import { expect, test } from "bun:test";

import { adopt, driveCode, isDrive, markOf, parseSettings, relinkDoubt, settingLines, settle, withMark, type DriveSettings } from "./drive-settings";

const base: DriveSettings = { encrypt: true, plain: [], keep: 10, trashDays: 90, trashAuto: false, hideNames: false, hideSizes: false, hideDates: false };
/** What a phone leaves on the drive, read back as another phone would read it. */
const onDrive = (s: DriveSettings) => parseSettings(JSON.stringify(s))!;

test("settings that are the same on the phone and the drive are left alone", () => {
  expect(settle(base, onDrive(base))).toEqual({ ask: [], write: false });
});

test("a drive with no settings yet takes this phone's without asking", () => {
  expect(settle(base, null)).toEqual({ ask: [], write: true });
});

test("a phone joining a drive is asked only about the settings that differ", () => {
  const phone = { ...base, keep: 3, trashDays: 30 };
  const q = settle(phone, onDrive(base));
  expect(q.ask).toEqual(["keep", "trashDays"]);
  expect(settingLines(q.ask, phone, onDrive(base))).toEqual([
    "Older versions kept: the drive has 10, this phone has 3",
    "Trash: the drive has 90 days, this phone has 30 days",
  ]);
});

test("adopting takes the drive's value for the differing settings and nothing else", () => {
  const phone = { ...base, keep: 3, hideNames: true };
  const drive = onDrive({ ...base, keep: 7, hideNames: true });
  expect(adopt(phone, drive, settle(phone, drive).ask)).toEqual({ ...base, keep: 7, hideNames: true });
});

test("a setting changed on this phone is asked about too, before it reaches the drive", () => {
  // The drive has a 90 day trash and the phone was just set to 60.
  const phone = { ...base, trashDays: 60 };
  const q = settle(phone, onDrive(base));
  expect(q).toEqual({ ask: ["trashDays"], write: false });
  expect(settingLines(q.ask, phone, onDrive(base))).toEqual(["Trash: the drive has 90 days, this phone has 60 days"]);
});

test("three phones on one drive end up with the same settings", () => {
  let drive: Partial<DriveSettings> | null = null;
  const phones = [{ ...base, keep: 10 }, { ...base, keep: 4 }, { ...base, keep: 7, trashAuto: true }];
  // Each phone backs up in turn; `useDrive` is its answer when asked.
  const backUp = (i: number, useDrive = true) => {
    const q = settle(phones[i], drive);
    if (q.ask.length && useDrive) phones[i] = adopt(phones[i], drive!, q.ask);
    if (q.ask.length || q.write) drive = onDrive(phones[i]);
    return q.ask;
  };
  expect(backUp(0)).toEqual([]);
  expect(backUp(1)).toEqual(["keep"]);
  expect(backUp(2)).toEqual(["keep", "trashAuto"]);
  expect(phones).toEqual([base, base, base]);
  // The first phone changes a setting and keeps it when asked: the other two are asked at their next backup.
  phones[0] = { ...base, trashDays: 60 };
  expect(backUp(0, false)).toEqual(["trashDays"]);
  expect(backUp(1)).toEqual(["trashDays"]);
  expect(backUp(2)).toEqual(["trashDays"]);
  expect(phones.every((p) => p.trashDays === 60)).toBe(true);
  expect(backUp(0)).toEqual([]);
});

test("a drive's settings written by an app that knows fewer settings cause no question", () => {
  const drive = parseSettings(JSON.stringify({ keep: 10, somethingNewer: 1 }))!;
  expect(settle(base, drive)).toEqual({ ask: [], write: true });
  expect(parseSettings("not json")).toBeNull();
});

test("two drives at the same address are told apart by the name each carries", () => {
  const first = withMark(null, "drive-a");
  const second = withMark(JSON.stringify({ ...base, keep: 4 }), "drive-b");
  // Naming a drive keeps the settings it already carries, and the name is not a setting.
  expect(parseSettings(second)).toEqual({ ...base, keep: 4 });
  expect(markOf(second)).toBe("drive-b");
  // With the second drive plugged in, only the link that knows it by that name counts as plugged in.
  expect(isDrive("drive-a", second)).toBe(false);
  expect(isDrive("drive-b", second)).toBe(true);
  expect(isDrive("drive-a", first)).toBe(true);
  // A drive with no name of its own at that address is another drive, never the one this phone knows.
  expect(isDrive("drive-a", null)).toBe(false);
  expect(isDrive("drive-a", JSON.stringify({ keep: 10 }))).toBe(false);
  // A link from before drives had names still works.
  expect(isDrive(undefined, null)).toBe(true);
});

test("a drive's short id comes from the name saved on it, so two drives in same-named folders differ", () => {
  expect(driveCode("mjk3x9a2q7w4zp")).toBe("A2Q7-W4ZP");
  expect(driveCode("mjk3x9a2q7w4zp")).toBe(driveCode("mjk3x9a2q7w4zp"));
  expect(driveCode("mjk3x9a2q7w4zp")).not.toBe(driveCode("mjk3x9a2b81kd0"));
  expect(driveCode(undefined)).toBe("");
});

test("Choose again asks before a blank drive or one with a different ID takes a drive's place", () => {
  const rows = ["drive-a", "drive-b", undefined];
  // The row's own drive is linked again without a word.
  expect(relinkDoubt("drive-a", "drive-a", rows)).toBe(null);
  // A blank drive, and a drive with an ID no row has, are asked about: add as new, or replace.
  expect(relinkDoubt("drive-a", undefined, rows)).toBe("blank");
  expect(relinkDoubt("drive-a", "drive-z", rows)).toBe("other");
  // A drive another row already knows goes to that row, and a row with no ID yet takes what it is given.
  expect(relinkDoubt("drive-a", "drive-b", rows)).toBe(null);
  expect(relinkDoubt(undefined, undefined, rows)).toBe(null);
  expect(relinkDoubt(undefined, "drive-z", rows)).toBe(null);
});
