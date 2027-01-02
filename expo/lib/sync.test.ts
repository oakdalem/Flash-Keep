import { expect, test } from "bun:test";

import { WrongKey } from "./seal";
import { spareSlot, SPARE_REST, keyRefused, type SpareCopy, type Unread, readList, writeList, foldersUnread, backupQueue, keepOf, aboutsFor, canPurge, deletedElsewhere, onDriveOnly, goneFromPhone, deletedBefore, leftOut, adoptVersions, driveNickname, newestCopy, versionPath, MANIFEST_PATH, TRASH_DAYS, purgeTrash, putBack, isPlain, isSealedPath, plainRules, memoryDrive, parseManifest, RecordDamaged, pickTarget, recheck, syncToDrive, type VaultFile } from "./sync";

const file = (name: string, hash: string): VaultFile => ({
  id: name, name, kind: "file", size: 100, hash, uri: `local:${hash}`, addedAt: 0, updatedAt: 0,
});

test("new data is written, unchanged data is skipped", async () => {
  const drive = memoryDrive();
  const first = await syncToDrive([file("a.pdf", "h1"), file("b.jpg", "h2")], drive);
  expect(first.steps).toEqual({ "a.pdf": "new", "b.jpg": "new" });
  expect(first.bytes).toBe(200);

  const second = await syncToDrive([file("a.pdf", "h1"), file("b.jpg", "h2")], drive);
  expect(second.steps).toEqual({ "a.pdf": "same", "b.jpg": "same" });
  expect(second.bytes).toBe(0);
});

test("changed data is written and the old copy is kept as a version", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1")], drive, { now: () => 1000 });
  const result = await syncToDrive([file("a.pdf", "h2")], drive, { now: () => 2000 });
  expect(result.steps["a.pdf"]).toBe("changed");
  const entry = result.manifest["a.pdf"];
  expect(entry.hash).toBe("h2");
  expect(entry.versions).toHaveLength(1);
  expect(drive.files.get("a.pdf")).toBe("local:h2");
  expect(drive.files.get(entry.versions[0].path)).toBe("local:h1");
});

test("the number of older versions is the person's choice, from 0 up to 10 and never more", async () => {
  expect(keepOf(3)).toBe(3);
  expect(keepOf(0)).toBe(0);
  expect(keepOf(50)).toBe(10);
  expect(keepOf(-2)).toBe(0);
  expect(keepOf(undefined)).toBe(10);
  const drive = memoryDrive();
  for (let i = 1; i <= 6; i++) await syncToDrive([file("a.pdf", `h${i}`)], drive, { keep: 3, now: () => i * 1000 });
  expect(parseManifest(drive.files.get(MANIFEST_PATH)!)["a.pdf"].versions).toHaveLength(3);
  const many = memoryDrive();
  for (let i = 1; i <= 14; i++) await syncToDrive([file("a.pdf", `h${i}`)], many, { keep: 50, now: () => i * 1000 });
  expect(parseManifest(many.files.get(MANIFEST_PATH)!)["a.pdf"].versions).toHaveLength(10);
});

test("keeps 10 older versions and drops the oldest beyond that", async () => {
  const drive = memoryDrive();
  let t = 0;
  for (let i = 0; i < 14; i++) {
    await syncToDrive([file("a.pdf", `h${i}`)], drive, { now: () => (t += 1000) });
  }
  const entry = parseManifest(await drive.readText(MANIFEST_PATH))["a.pdf"];
  expect(entry.hash).toBe("h13");
  expect(entry.versions).toHaveLength(10);
  expect(entry.versions.map((v) => v.hash)).toEqual(["h12", "h11", "h10", "h9", "h8", "h7", "h6", "h5", "h4", "h3"]);
  // current file + 10 older copies + the record of what is on the drive
  expect(drive.files.size).toBe(12);
});

test("turning encryption on rewrites the file under its encrypted name and keeps the plain copy as a version", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1")], drive, { now: () => 1000 });
  const sealed = { ...file("a.pdf", "h1"), sealed: true };
  const result = await syncToDrive([sealed], drive, { now: () => 2000 });
  expect(result.steps["a.pdf"]).toBe("changed");
  expect(result.manifest["a.pdf"]).toMatchObject({ sealed: true, path: "a.pdf.flashkeep" });
  expect(drive.files.has("a.pdf")).toBe(false);
  expect(drive.files.has("a.pdf.flashkeep")).toBe(true);
  expect((await syncToDrive([sealed], drive)).steps["a.pdf"]).toBe("same");
});

test("each drive is tracked on its own, so a drive that was unplugged catches up later", async () => {
  const a = memoryDrive();
  const b = memoryDrive();
  await syncToDrive([file("a.pdf", "h1")], a);
  expect((await syncToDrive([file("a.pdf", "h1"), file("b.jpg", "h2")], a)).steps).toEqual({ "a.pdf": "same", "b.jpg": "new" });
  expect((await syncToDrive([file("a.pdf", "h1"), file("b.jpg", "h2")], b)).steps).toEqual({ "a.pdf": "new", "b.jpg": "new" });
});

test("a backup goes to one drive at a time", () => {
  const drives = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const all = () => true;
  expect(pickTarget(drives, "b", all)).toEqual({ id: "b" });
  expect(pickTarget(drives, undefined, all)).toEqual({ id: "a" });
  // The chosen drive is unplugged: the one that is plugged in is used instead.
  expect(pickTarget(drives, "b", (d) => d.id === "c")).toEqual({ id: "c" });
  expect(pickTarget(drives, "b", () => false)).toBeNull();
});

test("backing up all plugged-in drives takes them one after another, the chosen drive first", () => {
  const drives = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  const all = () => true;
  expect(backupQueue(drives, "c", all, all).map((d) => d.id)).toEqual(["c", "a", "b", "d"]);
  // An unplugged drive, and one that already has everything, are left out.
  expect(backupQueue(drives, "c", (d) => d.id !== "a", (d) => d.id !== "b").map((d) => d.id)).toEqual(["c", "d"]);
  expect(backupQueue(drives, "a", () => false, all)).toEqual([]);
});

test("files in folders keep their folder on the drive, and their older copies beside them", async () => {
  const drive = memoryDrive();
  const inFolder = (hash: string) => ({ ...file("a.pdf", hash), path: "Taxes/2025/a.pdf" });
  await syncToDrive([inFolder("h1")], drive, { now: () => 1000 });
  expect(drive.files.has("Taxes/2025/a.pdf")).toBe(true);
  const result = await syncToDrive([inFolder("h2")], drive, { now: () => 2000 });
  const version = result.manifest["Taxes/2025/a.pdf"].versions[0].path;
  expect(version.startsWith("_versions/Taxes/2025/a.pdf/")).toBe(true);
  expect(version.endsWith(" a.pdf")).toBe(true);
});

test("a file the phone cannot read is left out and the copy on the drive is untouched", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1")], drive);
  const picky = { ...drive, canRead: async (uri: string) => uri !== "local:h2" };
  const result = await syncToDrive([file("a.pdf", "h2"), file("b.jpg", "h3")], picky);
  expect(result.missing).toEqual(["a.pdf"]);
  expect(result.steps).toEqual({ "b.jpg": "new" });
  expect(drive.files.get("a.pdf")).toBe("local:h1");
  expect(result.manifest["a.pdf"].versions).toHaveLength(0);
});

test("after a recheck, only what was deleted from the drive by hand is written again", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1"), file("b.jpg", "h2")], drive, { now: () => 1000 });
  await syncToDrive([file("a.pdf", "h1b"), file("b.jpg", "h2")], drive, { now: () => 2000 });
  drive.files.delete("a.pdf");

  const checked = await recheck(parseManifest(drive.files.get(MANIFEST_PATH)!), drive.exists!);
  expect(checked.gone).toBe(1);
  await drive.writeText(MANIFEST_PATH, JSON.stringify(checked.manifest));

  const result = await syncToDrive([file("a.pdf", "h1b"), file("b.jpg", "h2")], drive, { now: () => 3000 });
  expect(result.steps).toEqual({ "a.pdf": "new", "b.jpg": "same" });
  expect(drive.files.get("a.pdf")).toBe("local:h1b");
  // The older copy that was still on the drive is kept, and no version is invented for the deleted one.
  expect(result.manifest["a.pdf"].versions).toHaveLength(1);
  expect(result.manifest["a.pdf"].missing).toBeUndefined();

  const again = await recheck(result.manifest, drive.exists!);
  expect(again.gone).toBe(0);
});

test("a drive whose record can't be read is left untouched instead of being treated as empty", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1")], drive, { now: () => 1000 });
  const before = new Map(drive.files);
  const locked = { ...drive, readText: async () => { throw new Error("no access"); } };
  await expect(syncToDrive([file("a.pdf", "h1"), file("b.jpg", "h2")], locked)).rejects.toThrow("no access");
  expect(drive.files).toEqual(before);
});

test("a file left out of encryption is written readable while the others stay encrypted", async () => {
  const drive = memoryDrive();
  const rules = plainRules([], ["a.pdf", "b.jpg"], ["b.jpg"], true);
  const files = [file("a.pdf", "h1"), file("b.jpg", "h2")].map((f) => ({ ...f, sealed: !isPlain(f.name, rules) }));
  const result = await syncToDrive(files, drive);
  expect(result.manifest["a.pdf"]).toMatchObject({ sealed: true, path: "a.pdf.flashkeep" });
  expect(result.manifest["b.jpg"]).toMatchObject({ sealed: false, path: "b.jpg" });
  expect(drive.files.has("b.jpg.flashkeep")).toBe(false);
});

test("a folder left out of encryption covers files added to it later, and nothing outside it", () => {
  const all = ["Music/a.mp3", "Music/b.mp3", "Taxes/2025.pdf", "note.txt"];
  const rules = plainRules([], all, ["Music/a.mp3", "Music/b.mp3"], true);
  expect(rules).toEqual(["Music"]);
  expect(isPlain("Music/new.mp3", rules)).toBe(true);
  expect(isPlain("Music/Live/c.mp3", rules)).toBe(true);
  expect(isPlain("Musical.pdf", rules)).toBe(false);
  expect(isPlain("Taxes/2025.pdf", rules)).toBe(false);
  // Part of a folder is only those files.
  expect(plainRules([], all, ["Music/a.mp3", "note.txt"], true)).toEqual(["Music/a.mp3", "note.txt"]);
});

test("encrypting one file of a left-out folder again keeps the others readable", () => {
  const all = ["Music/a.mp3", "Music/b.mp3", "note.txt"];
  const rules = plainRules(["Music", "note.txt"], all, ["Music/a.mp3"], false);
  expect(isPlain("Music/a.mp3", rules)).toBe(false);
  expect(isPlain("Music/b.mp3", rules)).toBe(true);
  expect(isPlain("note.txt", rules)).toBe(true);
  expect(plainRules(rules, all, ["Music/b.mp3", "note.txt"], false)).toEqual([]);
});

test("an older copy is opened the way it was written, not the way the file is set now", () => {
  expect(isSealedPath("_versions/a.pdf.flashkeep/2026-12-18 16.40.12 a.pdf.flashkeep")).toBe(true);
  expect(isSealedPath("_versions/a.pdf/2026-12-18 16.40.12 a.pdf")).toBe(false);
});

const DAY = 86400000;

test("a file deleted on the phone goes into the drive's trash and stays on the drive with its older copies", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1"), file("b.jpg", "h2")], drive, { now: () => 1000 });
  await syncToDrive([file("a.pdf", "h1b"), file("b.jpg", "h2")], drive, { now: () => 2000 });
  const before = [...drive.files.keys()].filter((k) => k !== MANIFEST_PATH).sort();

  const result = await syncToDrive([file("b.jpg", "h2")], drive, { now: () => 5000, deleted: { "a.pdf": 3000 } });
  expect(result.trashed).toBe(1);
  expect(result.manifest["a.pdf"].trashedAt).toBe(5000);
  expect(result.manifest["a.pdf"].versions.length).toBe(1);
  expect(result.manifest["b.jpg"].trashedAt).toBeUndefined();
  expect([...drive.files.keys()].filter((k) => k !== MANIFEST_PATH).sort()).toEqual(before);

  // A later backup, from this phone or another, does not move the date.
  const again = await syncToDrive([file("b.jpg", "h2")], drive, { now: () => 9000, deleted: { "a.pdf": 3000 } });
  expect(again.trashed).toBe(0);
  expect(again.manifest["a.pdf"].trashedAt).toBe(5000);
});

test("trash can be deleted for good only 90 days after the date on the drive", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1")], drive, { now: () => 1000 });
  await syncToDrive([file("a.pdf", "h1b")], drive, { now: () => 2000 });
  const { manifest } = await syncToDrive([], drive, { now: () => 5000, deleted: { "a.pdf": 3000 } });
  const version = manifest["a.pdf"].versions[0].path;

  const early = await purgeTrash(drive, ["a.pdf"], 5000 + TRASH_DAYS * DAY - 1);
  expect(early).toMatchObject({ removed: 0, refused: 1 });
  expect(drive.files.has("a.pdf")).toBe(true);
  expect(drive.files.has(version)).toBe(true);

  const due = await purgeTrash(drive, ["a.pdf"], 5000 + TRASH_DAYS * DAY);
  expect(due).toMatchObject({ removed: 1, refused: 0 });
  expect(drive.files.has("a.pdf")).toBe(false);
  expect(drive.files.has(version)).toBe(false);
  expect(parseManifest(await drive.readText(MANIFEST_PATH))["a.pdf"]).toBeUndefined();
});

test("a file that is not in the trash can never be deleted for good", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1")], drive, { now: () => 1000 });
  expect(await purgeTrash(drive, ["a.pdf"], 1000 + 400 * DAY)).toMatchObject({ removed: 0, refused: 1 });
  expect(await purgeTrash(drive, ["a.pdf"], 1000 + 400 * DAY, TRASH_DAYS, true)).toMatchObject({ removed: 0, refused: 1 });
  expect(drive.files.has("a.pdf")).toBe(true);
});

test("the trash can be emptied before its days are up when asked: the file and its older copies go, the rest stays", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1"), file("b.pdf", "b1")], drive, { now: () => 1000 });
  await syncToDrive([file("a.pdf", "h1b"), file("b.pdf", "b1")], drive, { now: () => 2000 });
  const { manifest } = await syncToDrive([], drive, { now: () => 5000, deleted: { "a.pdf": 3000, "b.pdf": 3000 } });
  const version = manifest["a.pdf"].versions[0].path;

  // One minute into the trash, 90 days chosen.
  const done = await purgeTrash(drive, ["a.pdf"], 5000 + 60000, TRASH_DAYS, true);
  expect(done).toMatchObject({ removed: 1, refused: 0 });
  expect(drive.files.has("a.pdf")).toBe(false);
  expect(drive.files.has(version)).toBe(false);
  const left = parseManifest(await drive.readText(MANIFEST_PATH));
  expect(left["a.pdf"]).toBeUndefined();
  expect(left["b.pdf"].trashedAt).toBe(5000);
  expect(drive.files.has("b.pdf")).toBe(true);
});

test("a file put back, or still held by a phone, leaves the trash and is not trashed again", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1"), file("b.jpg", "h2")], drive, { now: () => 1000 });
  await syncToDrive([], drive, { now: () => 5000, deleted: { "a.pdf": 3000, "b.jpg": 3000 } });

  // Put back by hand: the phone that deleted it earlier does not trash it again.
  expect((await putBack(drive, ["a.pdf"], 6000))["a.pdf"].trashedAt).toBeUndefined();
  const next = await syncToDrive([], drive, { now: () => 7000, deleted: { "a.pdf": 3000, "b.jpg": 3000 } });
  expect(next.trashed).toBe(0);
  expect(next.manifest["a.pdf"].trashedAt).toBeUndefined();

  // The second phone still has b.jpg: its backup takes it out of the trash without writing it again.
  const other = await syncToDrive([file("b.jpg", "h2")], drive, { now: () => 8000 });
  expect(other.manifest["b.jpg"].trashedAt).toBeUndefined();
  expect(other.bytes).toBe(0);
});

const photo = (name: string, asset: string, data: string): VaultFile => ({
  id: asset, name, path: `Photos/${name}`, kind: "photo", size: 0, hash: `${asset}:1`, uri: data, addedAt: 0, updatedAt: 0, assetId: asset,
});

test("a photo restored to the phone is recognised by its data and not written again, on any drive that holds it", async () => {
  const a = memoryDrive();
  const b = memoryDrive();
  for (const d of [a, b]) await syncToDrive([photo("IMG_1.HEIC", "old", "pixels")], d, { now: () => 1000 });

  // Deleted from the library and restored from one drive: a new library id, the same data.
  for (const d of [a, b]) {
    const again = await syncToDrive([photo("IMG_1.HEIC", "new", "pixels")], d, { now: () => 2000 });
    expect(again.steps).toEqual({ new: "same" });
    expect(again.bytes).toBe(0);
    expect(again.manifest["Photos/IMG_1.HEIC"].versions).toHaveLength(0);
    expect(again.manifest["Photos/IMG_1.HEIC"].syncedAt).toBe(1000);
    // From now on it is skipped without looking at the data.
    expect(again.manifest["Photos/IMG_1.HEIC"].hash).toBe("new:1");
  }
});

test("a restored photo that comes back under another name is matched to the copy the drive already holds", async () => {
  const drive = memoryDrive();
  await syncToDrive([photo("IMG_1.HEIC", "old", "pixels")], drive);
  const again = await syncToDrive([photo("IMG_9001.HEIC", "new", "pixels")], drive);
  expect(again.steps).toEqual({ new: "same" });
  expect(again.moved).toEqual({ new: "Photos/IMG_1.HEIC" });
  expect(drive.files.has("Photos/IMG_9001.HEIC")).toBe(false);
});

test("two photos with the same data that the phone both holds are both kept", async () => {
  const drive = memoryDrive();
  const both = [photo("IMG_1.HEIC", "a", "pixels"), photo("IMG_2.HEIC", "b", "pixels")];
  const result = await syncToDrive(both, drive);
  expect(result.steps).toEqual({ a: "new", b: "new" });
  expect(result.moved).toEqual({});
});

test("a photo whose data really changed is written, with the old copy kept as a version", async () => {
  const drive = memoryDrive();
  await syncToDrive([photo("IMG_1.HEIC", "old", "pixels")], drive);
  const result = await syncToDrive([{ ...photo("IMG_1.HEIC", "old", "edited"), hash: "old:2" }], drive);
  expect(result.steps).toEqual({ old: "changed" });
  expect(result.manifest["Photos/IMG_1.HEIC"].versions).toHaveLength(1);
});

test("a copy written before fingerprints were recorded is checked against the data on the drive", async () => {
  const drive = memoryDrive();
  await syncToDrive([photo("IMG_1.HEIC", "old", "pixels")], drive);
  const legacy = parseManifest(drive.files.get(MANIFEST_PATH)!);
  delete legacy["Photos/IMG_1.HEIC"].content;
  drive.files.set(MANIFEST_PATH, JSON.stringify(legacy));
  const again = await syncToDrive([photo("IMG_1.HEIC", "new", "pixels")], drive);
  expect(again.steps).toEqual({ new: "same" });
  expect(again.manifest["Photos/IMG_1.HEIC"].content).toBe("pixels");
});

test("a restored photo whose copy sits in the drive's trash comes back out without being written again", async () => {
  const drive = memoryDrive();
  await syncToDrive([photo("IMG_1.HEIC", "old", "pixels")], drive, { now: () => 1000 });
  await syncToDrive([], drive, { now: () => 3000, deleted: { "Photos/IMG_1.HEIC": 2000 } });
  const again = await syncToDrive([photo("IMG_1.HEIC", "new", "pixels")], drive, { now: () => 4000 });
  expect(again.steps).toEqual({ new: "same" });
  expect(again.manifest["Photos/IMG_1.HEIC"].trashedAt).toBeUndefined();
  expect(again.manifest["Photos/IMG_1.HEIC"].restoredAt).toBe(4000);
});

test("an older copy that is on the drive but missing from its record is listed again", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("Photos/a.jpg", "h1")], drive, { now: () => 1000 });
  await syncToDrive([file("Photos/a.jpg", "h2")], drive, { now: () => 2000 });
  const record = parseManifest(drive.files.get(MANIFEST_PATH)!);
  const lost = { ...record, "Photos/a.jpg": { ...record["Photos/a.jpg"], versions: [] } };
  const sealed = versionPath("Photos/a.jpg.flashkeep", new Date(2026, 0, 5, 9, 30, 0).getTime());
  const found = [...(await drive.listVersions!()), { path: sealed, size: 7 }, { path: "_versions/gone.pdf/2026-01-01 10.00.00 gone.pdf", size: 1 }];

  const { manifest, adopted } = adoptVersions(lost, found);
  expect(adopted).toBe(3);
  // Newest first; an encrypted older copy belongs to the same file.
  expect(manifest["Photos/a.jpg"].versions.map((v) => v.path)).toEqual([sealed, versionPath("Photos/a.jpg", 1000)]);
  // An older copy of a file the record no longer knows can still be got back: it is the newest copy there is.
  expect(manifest["gone.pdf"].missing).toBe(true);
  expect(newestCopy("gone.pdf", manifest["gone.pdf"])?.path).toBe("_versions/gone.pdf/2026-01-01 10.00.00 gone.pdf");
  expect(newestCopy("Photos/a.jpg", manifest["Photos/a.jpg"])?.path).toBe("Photos/a.jpg");
  // Looking a second time adds nothing.
  expect(adoptVersions(manifest, found).adopted).toBe(0);

  // A backup to a drive whose record lost the older copy finds it again without writing anything.
  await drive.writeText(MANIFEST_PATH, JSON.stringify(lost));
  const again = await syncToDrive([file("Photos/a.jpg", "h2")], drive, { now: () => 3000 });
  expect(again.bytes).toBe(0);
  expect(again.manifest["Photos/a.jpg"].versions.map((v) => v.path)).toEqual([versionPath("Photos/a.jpg", 1000)]);
  expect(parseManifest(drive.files.get(MANIFEST_PATH)!)["Photos/a.jpg"].versions).toHaveLength(1);
});

test("after a drive's list is rebuilt, files with the same data are skipped, not written again", async () => {
  const drive = memoryDrive();
  const held = [{ ...file("doc.pdf", "h1"), sealed: true }, { ...file("Trip/notes.txt", "h2"), path: "Trip/notes.txt", name: "notes.txt", sealed: true }];
  await syncToDrive(held, drive, { now: () => 1000 });
  // The list is made again from the drive's files: no fingerprints, and the sizes of the encrypted copies.
  const rebuilt = adoptVersions({}, (await drive.listAll!()).map((f) => ({ ...f, size: 164 }))).manifest;
  await drive.writeText(MANIFEST_PATH, JSON.stringify(rebuilt));
  const before = new Map(drive.files);
  before.delete(MANIFEST_PATH);

  const again = await syncToDrive(held, drive, { now: () => 2000 });
  expect(again.bytes).toBe(0);
  expect(Object.values(again.steps)).toEqual(["same", "same"]);
  expect(again.manifest["doc.pdf"]).toMatchObject({ hash: "h1", size: 100, versions: [] });
  const after = new Map(drive.files);
  after.delete(MANIFEST_PATH);
  expect(after).toEqual(before);
  // From then on it is skipped without the data being read.
  expect((await syncToDrive(held, drive)).steps).toEqual({ "doc.pdf": "same", "Trip/notes.txt": "same" });
});

test("an encrypted file the drive's record lost is listed again and never overwritten", async () => {
  const drive = memoryDrive();
  await syncToDrive([{ ...file("doc.pdf", "h1"), sealed: true }, file("plain.txt", "p1")], drive, { now: () => 1000 });
  // The record is gone, as after a damaged or deleted record file.
  const { manifest, adopted } = adoptVersions({}, await drive.listAll!());
  expect(adopted).toBe(1);
  expect(newestCopy("doc.pdf", manifest["doc.pdf"])).toMatchObject({ path: "doc.pdf.flashkeep", sealed: true });
  // A readable file that is not in the record may not be the app's, so it is left alone.
  expect(manifest["plain.txt"]).toBeUndefined();

  // The next backup keeps the copy that was there as an older one instead of writing over it.
  await drive.writeText(MANIFEST_PATH, JSON.stringify(manifest));
  const result = await syncToDrive([{ ...file("doc.pdf", "h2"), sealed: true }], drive, { now: () => 2000 });
  expect(result.manifest["doc.pdf"].versions).toHaveLength(1);
  expect(drive.files.get(result.manifest["doc.pdf"].versions[0].path)).toBe("local:h1");
});

test("a file found on the drive that its record lost is never written over", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("keys.kdbx", "h1"), file("notes.txt", "n1")], drive, { now: () => 1000 });
  // The record is gone; the files are still on the drive.
  drive.files.delete(MANIFEST_PATH);

  const result = await syncToDrive([file("keys.kdbx", "h2"), file("notes.txt", "n1")], drive, { now: () => 2000 });
  // Different data: the copy that was there is kept as an older copy.
  expect(drive.files.get("keys.kdbx")).toBe("local:h2");
  expect(result.manifest["keys.kdbx"].versions).toHaveLength(1);
  expect(drive.files.get(result.manifest["keys.kdbx"].versions[0].path)).toBe("local:h1");
  // The same data: taken up again without being written.
  expect(result.steps["notes.txt"]).toBe("same");
  expect(result.bytes).toBe(100);
  expect(result.manifest["notes.txt"].versions).toHaveLength(0);
});

test("a drive whose folder is only a long id gets a short name; a named folder keeps its name", () => {
  expect(driveNickname("DCBFF800-F326-32F6-B54A-9389A4F82352", [])).toBe("Drive 1");
  expect(driveNickname("DCBFF800-F326-32F6-B54A-9389A4F82352", ["Drive 1", "Backup"])).toBe("Drive 2");
  expect(driveNickname("Backup", ["Drive 1"])).toBe("Backup");
});

test("a photo deleted in Photos counts as deleted, a renamed or restored one does not", () => {
  const have = [
    { name: "a.jpg", path: "Photos/a.jpg", assetId: "1" },
    { name: "b.jpg", path: "Photos/b.jpg", assetId: "2" },
    { name: "c.jpg", path: "Photos/c.jpg", assetId: "3" },
    { name: "notes.txt", path: "Docs/notes.txt" },
  ];
  // a is still there, b came back under a new library id, c is gone.
  const found = [{ path: "Photos/a.jpg", assetId: "1" }, { path: "Photos/b.jpg", assetId: "9" }];
  expect(goneFromPhone(have, found, "library").map((f) => f.path)).toEqual(["Photos/c.jpg"]);
  // A look that finds nothing deletes nothing.
  expect(goneFromPhone(have, [], "library")).toEqual([]);
});

test("choosing a folder again finds the files deleted from it, and leaves other folders alone", () => {
  const have = [
    { name: "a.txt", path: "Docs/a.txt" },
    { name: "b.txt", path: "Docs/Old/b.txt" },
    { name: "c.txt", path: "Docs2/c.txt" },
    { name: "d.jpg", path: "Docs/d.jpg", assetId: "4" },
  ];
  expect(goneFromPhone(have, [{ path: "Docs/a.txt" }], "folder").map((f) => f.path)).toEqual(["Docs/Old/b.txt"]);
  expect(goneFromPhone(have, [], "folder")).toEqual([]);
});

test("a second phone sees what the first one added, but not what is in the trash or what it deleted itself", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1"), file("b.pdf", "h2"), file("c.pdf", "h3"), file("d.pdf", "h4")], drive, { now: () => 1000 });
  // The first phone deletes b.pdf; its backup moves it to the trash.
  const after = await syncToDrive([file("a.pdf", "h1"), file("c.pdf", "h3"), file("d.pdf", "h4")], drive, { now: () => 3000, deleted: { "b.pdf": 2000 } });
  // The second phone holds a.pdf, and deleted d.pdf a moment ago.
  expect(onDriveOnly(after.manifest, new Set(["a.pdf"]), { "d.pdf": 4000 })).toEqual(["c.pdf"]);
  // Once added to the second phone, with the same data, it is skipped and not written again.
  const second = await syncToDrive([file("a.pdf", "h1"), file("c.pdf", "h3")], drive, { now: () => 5000 });
  expect(second.steps).toEqual({ "a.pdf": "same", "c.pdf": "same" });
  expect(second.manifest["b.pdf"].trashedAt).toBe(3000);
});

test("two phones' different photos with the same name are both kept, neither as an older copy of the other", async () => {
  const drive = memoryDrive();
  await syncToDrive([photo("IMG_1.HEIC", "phoneA", "beach")], drive);
  const second = await syncToDrive([photo("IMG_1.HEIC", "phoneB", "mountain")], drive);
  expect(second.moved).toEqual({ phoneB: "Photos/IMG_1 (phoneB).HEIC" });
  expect(second.manifest["Photos/IMG_1.HEIC"].versions).toHaveLength(0);
  expect(drive.files.get("Photos/IMG_1.HEIC")).toBe("beach");
  expect(drive.files.get("Photos/IMG_1 (phoneB).HEIC")).toBe("mountain");
  expect(onDriveOnly(second.manifest, new Set(["Photos/IMG_1 (phoneB).HEIC"]))).toEqual(["Photos/IMG_1.HEIC"]);
});

test("the same photo on two phones is read once by each, then skipped by both", async () => {
  const drive = memoryDrive();
  await syncToDrive([photo("IMG_1.HEIC", "phoneA", "beach")], drive);
  const b = await syncToDrive([photo("IMG_1.HEIC", "phoneB", "beach")], drive);
  expect(b.steps).toEqual({ phoneB: "same" });
  let looked = 0;
  for (const id of ["phoneA", "phoneB"]) {
    const again = await syncToDrive([photo("IMG_1.HEIC", id, "beach")], drive, { onLook: () => looked++ });
    expect(again.steps).toEqual({ [id]: "same" });
  }
  expect(looked).toBe(0);
});

test("a file one phone deleted is left in the trash on the phone that still has it, until that phone chooses", async () => {
  const drive = memoryDrive();
  await syncToDrive([file("a.pdf", "h1"), file("b.pdf", "h2")], drive, { now: () => 1000 });
  // The first phone deletes both.
  await syncToDrive([], drive, { now: () => 3000, deleted: { "a.pdf": 2000, "b.pdf": 2000 } });
  // The second phone still holds both, and b.pdf has changed there. Nothing is decided yet: neither is touched.
  const held = [file("a.pdf", "h1"), file("b.pdf", "h2-edited")];
  const waiting = await syncToDrive(held, drive, { now: () => 4000, untrash: new Set() });
  expect(waiting.asked).toEqual(["a.pdf", "b.pdf"]);
  expect(waiting.bytes).toBe(0);
  expect(waiting.manifest["a.pdf"].trashedAt).toBe(3000);
  expect(drive.files.get("b.pdf")).toBe("local:h2");
  expect(deletedElsewhere(waiting.manifest, new Set(["a.pdf", "b.pdf"]), new Set())).toEqual(["a.pdf", "b.pdf"]);
  // It keeps a.pdf: that one comes back out without being written again, and b.pdf stays in the trash.
  const kept = await syncToDrive(held, drive, { now: () => 5000, untrash: new Set(["a.pdf"]) });
  expect(kept.asked).toEqual(["b.pdf"]);
  expect(kept.bytes).toBe(0);
  expect(kept.manifest["a.pdf"].trashedAt).toBeUndefined();
  expect(kept.manifest["b.pdf"].trashedAt).toBe(3000);
  // The first phone's old deletion does not send it back to the trash.
  const first = await syncToDrive([], drive, { now: () => 6000, deleted: { "a.pdf": 2000, "b.pdf": 2000 } });
  expect(first.manifest["a.pdf"].trashedAt).toBeUndefined();
});

test("an encrypted file found on a drive whose record is lost is listed under the file's own name", () => {
  const { manifest } = adoptVersions({}, [{ path: "new.doc.flashkeep", size: 1 }, { path: "plain.doc", size: 1 }]);
  expect(manifest["new.doc"]).toMatchObject({ sealed: true, path: "new.doc.flashkeep" });
  expect(manifest["plain.doc"]).toBeUndefined();
});

test("with names hidden an encrypted file sits on the drive under a name that says nothing, and is still skipped, versioned and found", async () => {
  const drive = memoryDrive();
  let n = 0;
  const newId = () => `${(++n).toString(16).padStart(2, "0")}${"0".repeat(30)}`;
  const sealed = (hash: string) => ({ ...file("Vault/Tax return.pdf", hash), sealed: true });
  const readable = file("keys.kdbx", "k1");
  let t = 0;
  const now = () => (t += 1000);

  const first = await syncToDrive([sealed("h1"), readable], drive, { hide: { names: true, sizes: true }, newId, now });
  const entry = first.manifest["Vault/Tax return.pdf"];
  expect(entry.path).toBe("_data/01/01000000000000000000000000000000.flashkeep");
  // Nothing on the drive carries the name, apart from the record; a file left unencrypted keeps its own name.
  expect([...drive.files.keys()].filter((p) => p !== MANIFEST_PATH).sort()).toEqual([entry.path!, "keys.kdbx"]);
  expect(drive.wraps.get(entry.path!)).toMatchObject({ path: "Vault/Tax return.pdf", pad: true });
  expect(drive.wraps.has("keys.kdbx")).toBe(false);

  // Unchanged: skipped. Changed: the old copy becomes an older copy, the new data gets a new meaningless name.
  expect((await syncToDrive([sealed("h1"), readable], drive, { hide: { names: true }, newId, now })).steps["Vault/Tax return.pdf"]).toBe("same");
  const changed = await syncToDrive([sealed("h2"), readable], drive, { hide: { names: true, dates: true }, newId, now });
  const after = changed.manifest["Vault/Tax return.pdf"];
  expect(after.versions).toHaveLength(1);
  expect(drive.files.get(after.path!)).toBe("local:h2");
  expect(drive.files.get(after.versions[0].path)).toBe("local:h1");
  // With dates hidden too, the older copy's name carries no date and no file name.
  expect(after.versions[0].path).toMatch(/^_versions\/_data\/01\/0100[0-9a-f]+\.flashkeep\/[0-9a-f]{32}\.flashkeep$/);
  expect([...drive.files.keys()].some((p) => p.includes("Tax"))).toBe(false);

  // The record is lost: every hidden copy says what it is, so the file and its older copy are listed again by name.
  const all = await drive.listAll!();
  const { manifest } = adoptVersions({}, all, await aboutsFor(drive, {}, all));
  expect(Object.keys(manifest)).toEqual(["Vault/Tax return.pdf"]);
  expect(manifest["Vault/Tax return.pdf"]).toMatchObject({ sealed: true, path: after.path });
  expect(manifest["Vault/Tax return.pdf"].versions.map((v) => v.path)).toEqual([after.versions[0].path]);
  // With the record intact, a look at the drive adds nothing and opens no file.
  const again = adoptVersions(changed.manifest, all, await aboutsFor(drive, changed.manifest, all));
  expect(again.adopted).toBe(0);
});

test("the trash can be 30, 60 or 90 days; by hand it is refused before then, and automatic deleting takes only what is past it", async () => {
  const DAY = 86400000;
  const at = 1000 * DAY;
  const trashed = (days: number) => ({ hash: "h", size: 1, syncedAt: 1, versions: [{ savedAt: 1, hash: "o", size: 1, path: `_versions/x/${days}` }], trashedAt: at - days * DAY });
  expect(canPurge(trashed(31), at, 30)).toBe(true);
  expect(canPurge(trashed(29), at, 30)).toBe(false);
  expect(canPurge(trashed(61), at, 60)).toBe(true);
  expect(canPurge(trashed(61), at)).toBe(false);

  const seed = () => memoryDrive({ "old.pdf": trashed(31), "recent.pdf": trashed(29), "mine.pdf": trashed(40) });
  // By hand with 30 days chosen: the 29-day file is refused.
  const hand = await purgeTrash(seed(), ["old.pdf", "recent.pdf"], at, 30);
  expect(hand).toMatchObject({ removed: 1, refused: 1 });

  // Not automatic: a backup deletes nothing.
  const quiet = seed();
  expect((await syncToDrive([], quiet, { now: () => at })).purged).toBe(0);
  expect(quiet.files.has("old.pdf")).toBe(true);

  // Automatic after 30 days: only the file past 30 days goes, with its older copy. One this phone still holds waits for a choice.
  const drive = seed();
  const result = await syncToDrive([file("mine.pdf", "h")], drive, { now: () => at, purgeAfterDays: 30, untrash: new Set() });
  expect(result.purged).toBe(1);
  expect(Object.keys(result.manifest).sort()).toEqual(["mine.pdf", "recent.pdf"]);
  expect(drive.files.has("old.pdf")).toBe(false);
  expect(drive.files.has("_versions/x/31")).toBe(false);
  expect(drive.files.has("recent.pdf")).toBe(true);
  expect(result.asked).toEqual(["mine.pdf"]);
});

test("undoing a cleared history puts it back in order, around a backup made since, still 10 per drive", () => {
  const { mergeLog } = require("./sync") as typeof import("./sync");
  const cleared = [{ at: 30, driveId: "old" }, { at: 10, driveId: "old" }];
  expect(mergeLog([{ at: 40, driveId: "a" }, { at: 20, driveId: "a" }], cleared).map((r) => r.at)).toEqual([40, 30, 20, 10]);
  const ten = Array.from({ length: 10 }, (_, i) => ({ at: 100 - i, driveId: "a" }));
  expect(mergeLog([{ at: 200, driveId: "a" }], ten).map((r) => r.at)).toEqual([200, 100, 99, 98, 97, 96, 95, 94, 93, 92]);
});

test("the history keeps the last 10 backups of each drive, however often another drive is backed up", () => {
  const { trimLog } = require("./sync") as typeof import("./sync");
  const log = [
    ...Array.from({ length: 25 }, (_, i) => ({ at: 1000 - i, driveId: "a" })),
    ...Array.from({ length: 3 }, (_, i) => ({ at: 500 - i, driveId: "b" })),
  ];
  const kept = trimLog(log);
  expect(kept.filter((r) => r.driveId === "a").map((r) => r.at)).toEqual([1000, 999, 998, 997, 996, 995, 994, 993, 992, 991]);
  expect(kept.filter((r) => r.driveId === "b").length).toBe(3);
  expect(trimLog([{ at: 2, drive: "Old" }, { at: 1, drive: "Old" }], 1)).toEqual([{ at: 2, drive: "Old" }]);
});

// Picked files are told apart by size and date ("<size>-<date>"); before that they went by the md5 of their data.
const stamped = (name: string, stamp: string, data: string): VaultFile => ({ ...file(name, stamp), uri: data });

test("a file whose date changed but whose data did not is not written again", async () => {
  const drive = memoryDrive();
  await syncToDrive([stamped("Docs/a.pdf", "100-1", "data-1")], drive);
  const again = await syncToDrive([stamped("Docs/a.pdf", "100-2", "data-1")], drive);
  expect(again.steps["Docs/a.pdf"]).toBe("same");
  expect(again.manifest["Docs/a.pdf"].versions).toEqual([]);
  expect(again.manifest["Docs/a.pdf"].hash).toBe("100-2");
  // The other phone, still holding the first date, skips it too instead of writing it back.
  const other = await syncToDrive([stamped("Docs/a.pdf", "100-1", "data-1")], drive);
  expect(other.steps["Docs/a.pdf"]).toBe("same");
  expect(other.manifest["Docs/a.pdf"].versions).toEqual([]);
});

test("a copy written when files went by the fingerprint of their data is recognised, not rewritten", async () => {
  const md5 = "0123456789abcdef0123456789abcdef";
  const drive = memoryDrive({ "Docs/a.pdf": { hash: md5, size: 100, syncedAt: 1, versions: [] } });
  const run = await syncToDrive([stamped("Docs/a.pdf", "100-5", md5)], drive);
  expect(run.steps["Docs/a.pdf"]).toBe("same");
  expect(run.manifest["Docs/a.pdf"].versions).toEqual([]);
  expect(drive.files.get("Docs/a.pdf")).toBe(md5);
});

test("a file of the same size with different data is still written, and the old copy kept", async () => {
  const drive = memoryDrive();
  await syncToDrive([stamped("Docs/a.pdf", "100-1", "data-1")], drive);
  const run = await syncToDrive([stamped("Docs/a.pdf", "100-2", "data-2")], drive);
  expect(run.steps["Docs/a.pdf"]).toBe("changed");
  expect(run.manifest["Docs/a.pdf"].versions.length).toBe(1);
  expect(drive.files.get("Docs/a.pdf")).toBe("data-2");
});

test("a file brought back off a drive goes to the photo library, its own folder or a chosen folder, and into the app only as a last resort", () => {
  const { homeFor } = require("./sync") as typeof import("./sync");
  // A library photo goes back into the library when the app may add to it, otherwise into a folder like any file.
  expect(homeFor("Photos/a.jpg", { library: true, keepsAccess: true })).toBe("library");
  expect(homeFor("Photos/a.jpg", { library: false, keepsAccess: true })).toBe("folder");
  expect(homeFor("Photos/notes.pdf", { library: true, keepsAccess: true })).toBe("folder");
  expect(homeFor("Photos/2024/a.jpg", { library: true, keepsAccess: false })).toBe("folder");
  // A folder's file goes back into that folder while the app can open it, and waits when it can't.
  expect(homeFor("Work/a/b.txt", { library: true, keepsAccess: false, source: "open" })).toBe("source");
  expect(homeFor("Work/a/b.txt", { library: true, keepsAccess: false, source: "closed" })).toBe("blocked");
  expect(homeFor("Work/a/b.txt", { library: false, keepsAccess: false })).toBe("folder");
  // A file with no folder: a chosen folder where the phone keeps the way in, the app only where it does not.
  expect(homeFor("b.txt", { library: true, keepsAccess: true })).toBe("folder");
  expect(homeFor("b.txt", { library: true, keepsAccess: false })).toBe("app");
});

test("on Android only the camera, picture and video folders count as the gallery", () => {
  const { inGallery } = require("./sync") as typeof import("./sync");
  expect(inGallery("file:///storage/emulated/0/DCIM/Camera/IMG_1.jpg")).toBe(true);
  expect(inGallery("file:///storage/emulated/0/Pictures/Screenshots/s.png")).toBe(true);
  expect(inGallery("file:///storage/emulated/0/Movies/clip.mp4")).toBe(true);
  expect(inGallery("file:///storage/1A2B-3C4D/DCIM/100ANDRO/v.mp4")).toBe(true);
  // A picture lying among documents or downloads is a file of its folder, not a gallery photo.
  expect(inGallery("file:///storage/emulated/0/Documents/Taxes/scan.jpg")).toBe(false);
  expect(inGallery("file:///storage/emulated/0/Download/v.mp4")).toBe(false);
  expect(inGallery("file:///storage/emulated/0/Documents/My%20Pictures/a.jpg")).toBe(false);
  // An address that names no storage folder is left in.
  expect(inGallery("ph://ABC/L0/001")).toBe(true);
});

test("a backup that is stopped finishes the file in hand, leaves the rest, and the next backup carries on", async () => {
  const drive = memoryDrive();
  const files = [file("a.pdf", "h1"), file("b.jpg", "h2"), file("c.mov", "h3")];
  let written = 0;
  const first = await syncToDrive(files, drive, { onFile: () => written++, stop: () => written >= 1, purgeAfterDays: 30 });
  expect(first.stopped).toBe(true);
  expect(first.steps).toEqual({ "a.pdf": "new" });
  expect(drive.files.get("a.pdf")).toBe("local:h1");
  expect(drive.files.has("b.jpg")).toBe(false);
  expect(Object.keys(parseManifest(drive.files.get(MANIFEST_PATH)!))).toEqual(["a.pdf"]);

  const second = await syncToDrive(files, drive);
  expect(second.stopped).toBeFalsy();
  expect(second.steps).toEqual({ "a.pdf": "same", "b.jpg": "new", "c.mov": "new" });
});

test("a file another phone backed up can be sent to the trash instead of added here, and the rest stay on offer", async () => {
  const drive = memoryDrive();
  // Another phone backed up three files this phone has never held.
  await syncToDrive([file("Trip/a.jpg", "h1"), file("Trip/b.jpg", "h2"), file("c.pdf", "h3")], drive, { now: () => 1000 });
  const before = parseManifest(await drive.readText(MANIFEST_PATH));
  expect(onDriveOnly(before, new Set())).toEqual(["c.pdf", "Trip/a.jpg", "Trip/b.jpg"]);
  // This phone marks one for the trash: it leaves the list at once, and the others can still be added.
  const marked = { "Trip/b.jpg": 2000 };
  expect(onDriveOnly(before, new Set(), marked)).toEqual(["c.pdf", "Trip/a.jpg"]);
  // Its next backup, after adding the other two, dates the marked one into the drive's trash and leaves its data there.
  const after = await syncToDrive([file("Trip/a.jpg", "h1"), file("c.pdf", "h3")], drive, { now: () => 3000, deleted: marked });
  expect(after.trashed).toBe(1);
  expect(after.manifest["Trip/b.jpg"].trashedAt).toBe(3000);
  expect(after.manifest["Trip/a.jpg"].trashedAt).toBeUndefined();
  expect(drive.files.has("Trip/b.jpg")).toBe(true);
  expect(onDriveOnly(after.manifest, new Set(["Trip/a.jpg", "c.pdf"]), marked)).toEqual([]);
});

test("a file moved to another folder on the phone is not copied again or left in the trash, and a restore finds it in its new folder", async () => {
  const drive = memoryDrive();
  await syncToDrive([stamped("Docs/a.pdf", "100-1", "data-1")], drive, { now: () => 1000 });
  const moved = { ...stamped("Work/2026/a.pdf", "100-1", "data-1"), id: "Docs/a.pdf" };
  const run = await syncToDrive([moved], drive, { deleted: { "Docs/a.pdf": 2000 }, now: () => 3000 });
  expect(run.steps["Docs/a.pdf"]).toBe("same");
  expect(run.bytes).toBe(0);
  expect(run.relocated).toBe(1);
  // The record lists it under the new folder; the copy stays where it was on the drive.
  expect(Object.keys(run.manifest)).toEqual(["Work/2026/a.pdf"]);
  expect(run.manifest["Work/2026/a.pdf"].trashedAt).toBeUndefined();
  expect(newestCopy("Work/2026/a.pdf", run.manifest["Work/2026/a.pdf"])?.path).toBe("Docs/a.pdf");
  expect(drive.files.get("Docs/a.pdf")).toBe("data-1");
  expect(drive.files.has("Work/2026/a.pdf")).toBe(false);
  // The next backup skips it, and a change is written in the new folder with the old copy kept as an older one.
  expect((await syncToDrive([moved], drive)).relocated).toBe(0);
  const changed = await syncToDrive([{ ...stamped("Work/2026/a.pdf", "120-9", "data-2"), id: "Docs/a.pdf", size: 120 }], drive, { now: () => 4000 });
  expect(changed.manifest["Work/2026/a.pdf"].path).toBe("Work/2026/a.pdf");
  expect(drive.files.get("Work/2026/a.pdf")).toBe("data-2");
  expect(drive.files.get(changed.manifest["Work/2026/a.pdf"].versions[0].path)).toBe("data-1");
});

test("a renamed file is recognised by its data, and a different file of the same size is still copied", async () => {
  const drive = memoryDrive();
  await syncToDrive([stamped("Docs/a.pdf", "100-1", "data-1")], drive, { now: () => 1 });
  const renamed = await syncToDrive([stamped("Docs/report.pdf", "100-1", "data-1")], drive, { deleted: { "Docs/a.pdf": 5 }, now: () => 10 });
  expect(renamed.relocated).toBe(1);
  expect(renamed.bytes).toBe(0);
  const other = await syncToDrive([stamped("Docs/other.pdf", "100-7", "data-9")], drive, { deleted: { "Docs/report.pdf": 20 }, now: () => 30 });
  expect(other.relocated).toBe(0);
  expect(other.steps["Docs/other.pdf"]).toBe("new");
  expect(other.manifest["Docs/report.pdf"].trashedAt).toBeDefined();
});

test("a file another phone still lists is never taken for a moved one", async () => {
  const drive = memoryDrive();
  await syncToDrive([stamped("Docs/a.pdf", "100-1", "data-1")], drive, { now: () => 1 });
  // Not deleted anywhere, so not in the trash: the same file added under another folder is written as its own copy.
  const run = await syncToDrive([stamped("Work/a.pdf", "100-1", "data-1")], drive);
  expect(run.relocated).toBe(0);
  expect(run.manifest["Docs/a.pdf"]).toBeDefined();
  expect(drive.files.get("Work/a.pdf")).toBe("data-1");
});

test("a new file in the folder a moved file left is written beside the moved file's copy, never over it", async () => {
  const drive = memoryDrive();
  await syncToDrive([stamped("Docs/a.pdf", "100-1", "data-1")], drive, { now: () => 1 });
  await syncToDrive([stamped("Work/a.pdf", "100-1", "data-1")], drive, { deleted: { "Docs/a.pdf": 5 }, now: () => 10 });
  const run = await syncToDrive([stamped("Work/a.pdf", "100-1", "data-1"), stamped("Docs/a.pdf", "300-4", "data-3")], drive);
  expect(run.manifest["Work/a.pdf"].path).toBe("Docs/a.pdf");
  expect(run.manifest["Docs/a.pdf"].path).toBe("Docs/a (2).pdf");
  expect(drive.files.get("Docs/a.pdf")).toBe("data-1");
  expect(drive.files.get("Docs/a (2).pdf")).toBe("data-3");
  expect(run.manifest["Docs/a.pdf"].versions).toEqual([]);
});

test("a folder is asked for again only when its files are read in place and it can't be reached", () => {
  const sources = { Work: "content://work", Trips: "content://trips", Old: "content://old" };
  const files = [
    { name: "a.pdf", path: "Work/a.pdf" },
    { name: "b.jpg", path: "Trips/b.jpg", ref: "content://trips/b.jpg" },
    { name: "c.txt", path: "Old/c.txt", ref: "content://old/c.txt" },
  ];
  expect(foldersUnread(sources, files, (uri) => uri !== "content://old")).toEqual(["Old"]);
  // Work's file is held by the app itself, so its folder is never asked for.
  expect(foldersUnread(sources, files, () => false)).toEqual(["Trips", "Old"]);
  expect(foldersUnread(sources, files, () => true)).toEqual([]);
});

test("a drive's list that is empty or cut off is never read as an empty drive", async () => {
  // No list at all is a drive that holds nothing yet.
  expect(parseManifest(null)).toEqual({});
  expect(parseManifest("{}")).toEqual({});
  // An empty file, a list cut off mid-save and text that is not a list are damage.
  expect(() => parseManifest("")).toThrow(RecordDamaged);
  expect(() => parseManifest('{"a.pdf":{"hash":"h","si')).toThrow(RecordDamaged);
  expect(() => parseManifest("null")).toThrow(RecordDamaged);
  // A backup onto such a drive stops before anything is written, so nothing is copied twice or sent to the trash.
  const drive = memoryDrive();
  drive.files.set(MANIFEST_PATH, "");
  const file: VaultFile = { id: "1", name: "a.pdf", uri: "file:///a.pdf", hash: "h", size: 3, modifiedAt: 1 };
  await expect(syncToDrive([file], drive)).rejects.toThrow(RecordDamaged);
  expect([...drive.files.keys()]).toEqual([MANIFEST_PATH]);
  expect(drive.files.get(MANIFEST_PATH)).toBe("");
});

test("a damaged or missing list is read from the drive's spare copy, and a wrong key is never worked around", async () => {
  const good = JSON.stringify({ "a.txt": { hash: "h", size: 1, syncedAt: 1, versions: [], trashedAt: 5 } });
  const damaged = async (): Promise<string | null> => {
    throw new RecordDamaged("empty");
  };
  expect(await readList(async () => good, async () => "old")).toBe(good);
  // Cut off while being saved, empty, or gone: the spare answers, trash dates and all.
  expect(parseManifest(await readList(damaged, async () => good))["a.txt"].trashedAt).toBe(5);
  expect(await readList(async () => "", async () => good)).toBe(good);
  expect(await readList(async () => null, async () => good)).toBe(good);
  // No list and no spare is a new drive; a damaged list with no usable spare is still damaged, never empty.
  expect(await readList(async () => null, async () => null)).toBeNull();
  await expect(readList(damaged, async () => null)).rejects.toBeInstanceOf(RecordDamaged);
  await expect(readList(damaged, async () => "{cut")).rejects.toBeInstanceOf(RecordDamaged);
  await expect(readList(damaged, damaged)).rejects.toBeInstanceOf(RecordDamaged);
  const refused = async (): Promise<string | null> => {
    throw new Error("key");
  };
  await expect(readList(refused, async () => good)).rejects.toThrow("key");
});

test("the spare copy of the list is only replaced once the list itself is saved", async () => {
  const order: string[] = [];
  await writeList(async () => void order.push("list"), async () => void order.push("spare"));
  expect(order).toEqual(["list", "spare"]);
  // The list could not be saved: the spare, still whole, is left as it is.
  const kept: string[] = [];
  await expect(writeList(async () => { throw new Error("unplugged"); }, async () => void kept.push("spare"))).rejects.toThrow("unplugged");
  expect(kept).toEqual([]);
  // The list is saved even when the spare then can't be.
  await writeList(async () => {}, async () => { throw new Error("unplugged"); });
});

test("a save replaces only one spare copy of the list, so the other stays untouched on the drive", async () => {
  const whole = (at: number): SpareCopy => ({ whole: true, at });
  let looks = 0;
  const look = (spares: (SpareCopy | null)[]) => async () => {
    looks++;
    return spares;
  };
  // A new drive: the first spare is written. Saves that follow each other keep replacing that same one, without looking again.
  expect(await spareSlot("usb-a", 1_000, look([null, null]))).toBe(0);
  expect(await spareSlot("usb-a", 60_000, look([whole(1_000), null]))).toBe(0);
  expect(await spareSlot("usb-a", 60_000 + SPARE_REST - 1, look([whole(60_000), null]))).toBe(0);
  expect(looks).toBe(1);
  // After a pause the first spare has long reached the drive: only now is the other one written.
  const later = 60_000 + SPARE_REST * 3;
  expect(await spareSlot("usb-a", later, look([whole(60_000), null]))).toBe(1);
  // Both whole: the older one is replaced.
  expect(await spareSlot("usb-b", later, look([whole(5), whole(9)]))).toBe(0);
  expect(await spareSlot("usb-c", later, look([whole(9), whole(5)]))).toBe(1);
  // A spare that was emptied by a cable pulled too soon is the one replaced, however new it looks; the whole one is kept.
  expect(await spareSlot("usb-d", later, look([whole(5), { whole: false, at: 9 }]))).toBe(1);
  expect(await spareSlot("usb-e", later, look([{ whole: false, at: 9 }, whole(5)]))).toBe(0);
});

test("rebuilding a drive's list leaves out hidden copies that are empty or cut short, and stops only for a key that opens none", async () => {
  const good = "_data/aa/aa01.flashkeep";
  const empty = "_data/bb/bb01.flashkeep";
  const other = "_data/cc/cc01.flashkeep";
  const found = [good, empty, other].map((path) => ({ path, size: 10 }));
  const drive = memoryDrive();
  drive.aboutOf = async (path) => {
    if (path === good) return { path: "Vault/Tax return.pdf", at: 7 };
    if (path === other) throw new WrongKey("the key does not open this file");
    throw new Error("the encrypted file is cut short");
  };
  const unread: Unread = { key: [], damaged: [] };
  const abouts = await aboutsFor(drive, {}, found, unread);
  expect(unread).toEqual({ key: [other], damaged: [empty] });
  // The key opened one copy, so it is the drive's key: the list is rebuilt from the healthy copy alone.
  expect(keyRefused(Object.keys(abouts).length, unread)).toBe(false);
  const { manifest } = adoptVersions({}, found, abouts);
  expect(Object.keys(manifest)).toEqual(["Vault/Tax return.pdf"]);
  // Damaged copies alone never read as a wrong key.
  expect(keyRefused(0, { key: [], damaged: [empty] })).toBe(false);
  // A key that opened nothing and was refused is not the drive's key.
  expect(keyRefused(0, { key: [other], damaged: [empty] })).toBe(true);
});

test("a folder added again asks about files deleted in the app earlier, not about the rest", () => {
  const found = [{ path: "Docs/a.txt" }, { path: "Docs/b.txt" }, { path: "Docs/c.txt" }];
  // a.txt was deleted in the app and is still in the folder; b.txt is held; c.txt is new.
  expect(deletedBefore(found, new Set(["Docs/b.txt"]), { "Docs/a.txt": 5 })).toEqual(["Docs/a.txt"]);
  // Added back since (held again): nothing to ask.
  expect(deletedBefore(found, new Set(["Docs/a.txt", "Docs/b.txt"]), { "Docs/a.txt": 5 })).toEqual([]);
  expect(deletedBefore(found, new Set(), {})).toEqual([]);
});

test("photos removed in the app and still on the phone are the ones asked about", () => {
  const found = [{ path: "Photos/a.jpg", assetId: "A" }, { path: "Photos/b.jpg", assetId: "B" }, { path: "Photos/c.jpg" }];
  expect(leftOut(found, ["A", "gone"]).map((p) => p.path)).toEqual(["Photos/a.jpg"]);
  expect(leftOut(found)).toEqual([]);
});
