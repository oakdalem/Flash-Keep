import { expect, test } from "bun:test";

import { MANIFEST_PATH, memoryDrive, parseManifest, pickTarget, recheck, syncToDrive, type VaultFile } from "./sync";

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
  expect(result.manifest["a.pdf"]).toMatchObject({ sealed: true, path: "a.pdf.baykeep" });
  expect(drive.files.has("a.pdf")).toBe(false);
  expect(drive.files.has("a.pdf.baykeep")).toBe(true);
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
