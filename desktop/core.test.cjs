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

test("a drive is listed: encrypted files, older copies, readable files and the trash", async () => {
  const d = drive();
  d.put("Photos/a.jpg.flashkeep", seal(Buffer.from("first"), key, 4));
  d.put("Photos/b.jpg.flashkeep", seal(Buffer.from("second"), key, 4));
  d.put("keys.kdbx", "readable");
  d.put("_versions/Photos/a.jpg.flashkeep/2026-12-18 16.40.12 a.jpg.flashkeep", seal(Buffer.from("older"), key, 4));
  d.put("_flashkeep.json", JSON.stringify({ "Photos/b.jpg": { trashedAt: 5 } }));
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
  d.put("Vault/empty.txt.flashkeep", seal(Buffer.alloc(0), key, 4));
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

// ---- Files exactly as the phone app writes them: its own layout code (expo/lib/seal.ts) with Node's AES-256-GCM standing in for the phone's.
const phone = require("../expo/lib/seal.ts");
const box = (k) => ({
  random: (n) => new Uint8Array(crypto.randomBytes(n)),
  seal: async (plain, aad) => {
    const nonce = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", k, nonce);
    c.setAAD(aad);
    return new Uint8Array(Buffer.concat([nonce, c.update(plain), c.final(), c.getAuthTag()]));
  },
  open: async () => {
    throw new Error("not used");
  },
});
async function phoneSeal(data, about, pad = false, chunk = 4096) {
  let at = 0;
  const parts = [];
  await phone.sealStream(
    { readBytes: (n) => data.subarray(at, (at += Math.min(n, data.length - at))) },
    { writeBytes: (b) => void parts.push(Buffer.from(b)) },
    box(key),
    about,
    { size: data.length, pad, chunk },
  );
  return Buffer.concat(parts);
}

test("a drive written by the phone with names, sizes and dates hidden opens here: names from the encrypted record, data exact", async () => {
  const d = drive();
  const tax = crypto.randomBytes(20_000);
  const old = crypto.randomBytes(9_000);
  const photo = crypto.randomBytes(5_000);
  const id = (n) => `${n}${"0".repeat(31)}`;
  d.put(`_data/a0/${id("a")}.flashkeep`, await phoneSeal(tax, { path: "Vault/Tax return.pdf", at: 2000 }, true));
  d.put(`_versions/_data/b0/${id("b")}.flashkeep/${id("c")}.flashkeep`, await phoneSeal(old, { path: "Vault/Tax return.pdf", at: Date.UTC(2026, 0, 5) }, true));
  d.put("Photos/IMG_1.HEIC.flashkeep", await phoneSeal(photo, { path: "Photos/IMG_1.HEIC", at: 1 }));
  d.put(`_data/d0/${id("d")}.flashkeep`, await phoneSeal(Buffer.from("not in the record"), { path: "Notes/stray.txt", at: 3 }));
  const record = {
    "Vault/Tax return.pdf": { hash: "h", size: 20000, syncedAt: 2000, sealed: true, path: `_data/a0/${id("a")}.flashkeep`, trashedAt: 77, versions: [{ savedAt: Date.UTC(2026, 0, 5), hash: "", size: 0, path: `_versions/_data/b0/${id("b")}.flashkeep/${id("c")}.flashkeep` }] },
    "Photos/IMG_1.HEIC": { hash: "p", size: 5000, syncedAt: 1, sealed: true, path: "Photos/IMG_1.HEIC.flashkeep", versions: [] },
  };
  d.put("_flashkeep.sealed", await phoneSeal(Buffer.from(JSON.stringify(record)), {}));

  // Without the key: the files are counted but the hidden ones have no names, and nothing about them shows on the drive.
  const locked = await core.scan(d.root);
  assert.equal(locked.recordState, "locked");
  assert.equal(locked.nameless, 3);
  assert.equal(await core.checkKey(d.root, locked.items, crypto.randomBytes(32)), "wrong");
  assert.equal(await core.checkKey(d.root, locked.items, key), "ok");

  const { items, recordState, nameless } = await core.scan(d.root, key);
  assert.equal(recordState, "sealed");
  assert.equal(nameless, 0);
  assert.deepEqual(
    items.map((i) => [i.path, !!i.older, i.trashedAt]),
    [
      ["Notes/stray.txt", false, null],
      ["Photos/IMG_1.HEIC", false, null],
      ["Vault/Tax return.pdf", false, 77],
      ["Vault/Tax return.pdf", true, 77],
    ],
  );
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "fk-out-"));
  assert.deepEqual(await core.saveMany(d.root, items, out, key), { done: 4, failed: [] });
  assert.ok(fs.readFileSync(path.join(out, "Vault", "Tax return.pdf")).equals(tax));
  assert.ok(fs.readFileSync(path.join(out, "Photos", "IMG_1.HEIC")).equals(photo));
  assert.equal(fs.readFileSync(path.join(out, "Notes", "stray.txt"), "utf8"), "not in the record");
  const olderCopy = fs.readdirSync(path.join(out, "Vault")).find((n) => n.includes("older copy"));
  assert.ok(fs.readFileSync(path.join(out, "Vault", olderCopy)).equals(old));
  // Padded on the drive, exact once saved.
  assert.ok(fs.statSync(path.join(d.root, `_data/a0/${id("a")}.flashkeep`)).size > 20_000);

  // A hidden file that is empty or cut short is told apart from one that only waits for the key.
  d.put(`_data/e0/${id("e")}.flashkeep`, Buffer.alloc(0));
  const strayFile = fs.readFileSync(path.join(d.root, `_data/d0/${id("d")}.flashkeep`));
  d.put(`_data/f0/${id("f")}.flashkeep`, strayFile.subarray(0, 30));
  const holes = await core.scan(d.root, key);
  assert.equal(holes.broken, 2);
  assert.equal(holes.nameless, 0);
  assert.deepEqual(holes.items.filter((i) => i.broken).map((i) => i.broken).sort(), ["damaged", "empty"]);
  assert.equal((await core.scan(d.root)).items.filter((i) => i.broken).length, 1);
  const other = await core.scan(d.root, crypto.randomBytes(32));
  assert.equal(other.broken, 2);
  assert.ok(other.nameless > 0);
  fs.rmSync(path.join(d.root, "_data/e0"), { recursive: true });
  fs.rmSync(path.join(d.root, "_data/f0"), { recursive: true });

  // A list that was cut off while being saved is damaged, not locked: the files are still found and named.
  const whole = fs.readFileSync(path.join(d.root, "_flashkeep.sealed"));
  d.put("_flashkeep.sealed", whole.subarray(0, whole.length - 9));
  const cut = await core.scan(d.root, key);
  assert.equal(cut.recordState, "damaged");
  assert.equal(cut.nameless, 0);
  d.put("_flashkeep.sealed", Buffer.alloc(0));
  assert.equal((await core.scan(d.root)).recordState, "damaged");
  const empty = await core.scan(d.root, key);
  assert.equal(empty.recordState, "damaged");
  assert.ok(empty.items.some((i) => i.path === "Photos/IMG_1.HEIC"));

  // With the spare copy of the list on the drive, a damaged list costs nothing: the trash is still known,
  // and the spare is never shown as a backed-up file.
  d.put("_flashkeep.spare.sealed", whole);
  const spared = await core.scan(d.root, key);
  assert.equal(spared.recordState, "sealed");
  assert.equal(spared.items.find((i) => i.path === "Vault/Tax return.pdf" && !i.older).trashedAt, 77);
  assert.ok(!spared.items.some((i) => i.path.includes("_flashkeep.spare")));
  assert.equal((await core.scan(d.root)).recordState, "locked");

  // The phone keeps two spares and replaces one at a time. With the list and one spare both emptied by a cable pulled
  // too soon, the other spare still answers, and neither spare is shown as a backed-up file.
  d.put("_flashkeep.spare.sealed", Buffer.alloc(0));
  d.put("_flashkeep.spare.2.sealed", whole);
  const second = await core.scan(d.root, key);
  assert.equal(second.recordState, "sealed");
  assert.equal(second.items.find((i) => i.path === "Vault/Tax return.pdf" && !i.older).trashedAt, 77);
  assert.ok(!second.items.some((i) => i.path.includes("_flashkeep.spare")));
});

test("a phone-written file that was cut short, or had two pieces swapped, is refused", async () => {
  const d = drive();
  const data = crypto.randomBytes(10_000);
  const sealed = await phoneSeal(data, { path: "a.bin", at: 1 }, false, 1000);
  const starts = [];
  for (let at = 20; at < sealed.length; ) {
    const n = (((sealed[at] & 127) << 24) | (sealed[at + 1] << 16) | (sealed[at + 2] << 8) | sealed[at + 3]) >>> 0;
    starts.push([at, 4 + n]);
    at += 4 + n;
  }
  const piece = (i) => sealed.subarray(starts[i][0], starts[i][0] + starts[i][1]);
  d.put("good.bin.flashkeep", sealed);
  d.put("cut.bin.flashkeep", sealed.subarray(0, starts[5][0]));
  d.put("noend.bin.flashkeep", sealed.subarray(0, starts[starts.length - 1][0]));
  d.put("swapped.bin.flashkeep", Buffer.concat([sealed.subarray(0, 20), piece(0), piece(2), piece(1), ...starts.slice(3).map((_, i) => piece(i + 3))]));
  const { items } = await core.scan(d.root, key);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "fk-out-"));
  const result = await core.saveMany(d.root, items, out, key);
  assert.equal(result.done, 1);
  assert.deepEqual(result.failed.map((f) => f.path).sort(), ["cut.bin", "noend.bin", "swapped.bin"]);
  assert.deepEqual(fs.readdirSync(out), ["good.bin"]);
  assert.ok(fs.readFileSync(path.join(out, "good.bin")).equals(data));
});
