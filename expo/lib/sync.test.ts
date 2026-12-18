import { expect, test } from "bun:test";

import { MANIFEST_PATH, memoryDrive, parseManifest, syncToDrive, type VaultFile } from "./sync";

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
