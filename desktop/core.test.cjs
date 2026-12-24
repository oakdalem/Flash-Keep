// Run with: node --test   (from the desktop folder)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const core = require("./core.cjs");

const KEY_TEXT = "0011 2233 4455 6677 8899 AABB CCDD EEFF 0011 2233 4455 6677 8899 AABB CCDD EEFF";
const key = core.parseKey(KEY_TEXT);

// Writes a file the way the phone does: "BKP1", then [4-byte length][nonce + data + tag] for each piece.
function seal(data, k, pieceSize) {
  const parts = [Buffer.from("BKP1")];
  for (let at = 0; at < data.length; at += pieceSize) {
    const nonce = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", k, nonce);
    const body = Buffer.concat([nonce, c.update(data.subarray(at, at + pieceSize)), c.final(), c.getAuthTag()]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    parts.push(len, body);
  }
  return Buffer.concat(parts);
}

function drive() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fk-drive-"));
  const put = (rel, data) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), data);
  };
  return { root, put };
}

test("the recovery key is read with or without spaces, and a short one is refused", () => {
  assert.equal(key.length, 32);
  assert.deepEqual(core.parseKey(KEY_TEXT.replace(/ /g, "").toLowerCase()), key);
  assert.equal(core.parseKey("0011 2233"), null);
});

test("a drive is listed: both endings, older copies, readable files and the trash", async () => {
  const d = drive();
  d.put("Photos/a.jpg.baykeep", seal(Buffer.from("old ending"), key, 4));
  d.put("Photos/b.jpg.flashkeep", seal(Buffer.from("new ending"), key, 4));
  d.put("keys.kdbx", "readable");
  d.put("_versions/Photos/a.jpg.baykeep/2026-12-18 16.40.12 a.jpg.baykeep", seal(Buffer.from("older"), key, 4));
  d.put("_baykeep.json", JSON.stringify({ "Photos/b.jpg": { trashedAt: 5 } }));
  d.put(".DS_Store", "junk");
  const { items, record } = await core.scan(d.root);
  assert.equal(record, true);
  assert.deepEqual(
    items.map((i) => [i.path, i.sealed, i.older, i.trashedAt]),
    [
      ["keys.kdbx", false, null, null],
      ["Photos/a.jpg", true, null, null],
      ["Photos/a.jpg", true, "2026-12-18 16:40:12", null],
      ["Photos/b.jpg", true, null, 5],
    ],
  );
});

test("files come back byte for byte, in their folders, and nothing is written over", async () => {
  const d = drive();
  const big = crypto.randomBytes(300_000);
  d.put("Vault/big.bin.flashkeep", seal(big, key, 65536));
  d.put("Vault/empty.txt.baykeep", seal(Buffer.alloc(0), key, 4));
  d.put("notes.txt", "plain");
  d.put("_versions/notes.txt/2026-01-05 09.30.00 notes.txt", "older plain");
  const { items } = await core.scan(d.root);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "fk-out-"));
  fs.writeFileSync(path.join(out, "notes.txt"), "already here");
  const result = await core.saveMany(d.root, items, out, key);
  assert.deepEqual(result, { done: 4, failed: [] });
  assert.ok(fs.readFileSync(path.join(out, "Vault", "big.bin")).equals(big));
  assert.equal(fs.readFileSync(path.join(out, "Vault", "empty.txt")).length, 0);
  assert.equal(fs.readFileSync(path.join(out, "notes.txt"), "utf8"), "already here");
  assert.equal(fs.readFileSync(path.join(out, "notes (2).txt"), "utf8"), "plain");
  assert.equal(fs.readFileSync(path.join(out, "notes (older copy 2026-01-05 09.30.00).txt"), "utf8"), "older plain");
});

test("a wrong key, a damaged file and a cut-off file fail and leave no half-written copy", async () => {
  const d = drive();
  const good = seal(Buffer.from("secret data here"), key, 8);
  const flipped = Buffer.from(good);
  flipped[flipped.length - 20] ^= 1;
  d.put("good.txt.flashkeep", good);
  d.put("flipped.txt.flashkeep", flipped);
  d.put("cut.txt.flashkeep", good.subarray(0, good.length - 5));
  d.put("fake.txt.flashkeep", "not ours at all");
  const { items } = await core.scan(d.root);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "fk-out-"));
  const result = await core.saveMany(d.root, items, out, key);
  assert.equal(result.done, 1);
  assert.deepEqual(result.failed.map((f) => f.path).sort(), ["cut.txt", "fake.txt", "flipped.txt"]);
  assert.deepEqual(fs.readdirSync(out), ["good.txt"]);

  const other = crypto.randomBytes(32);
  assert.equal(await core.checkKey(d.root, items.filter((i) => i.path === "good.txt"), other), "wrong");
  assert.equal(await core.checkKey(d.root, items.filter((i) => i.path === "good.txt"), key), "ok");
  const wrong = await core.saveMany(d.root, items, fs.mkdtempSync(path.join(os.tmpdir(), "fk-out-")), other);
  assert.equal(wrong.done, 0);
});

test("the drive is only read: saving into the drive's own folder is refused", async () => {
  const d = drive();
  d.put("a.txt", "x");
  const { items } = await core.scan(d.root);
  await assert.rejects(core.saveMany(d.root, items, path.join(d.root, "out"), key), { code: "inside" });
  await assert.rejects(core.saveMany(d.root, items, d.root, key), { code: "inside" });
  assert.deepEqual(fs.readdirSync(d.root), ["a.txt"]);
});
