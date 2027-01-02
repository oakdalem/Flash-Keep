// Reads a Flash Keep backup drive and turns its files back into readable ones. No Electron here, so the same code
// runs in the desktop app, in cli.cjs and in the tests. It never writes inside the drive's folder.
// The format is described in docs/HANDOFF.md, "The on-drive format".
"use strict";
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const crypto = require("node:crypto");

const MAGIC = Buffer.from("BKP1");
const MAGIC2 = Buffer.from("BKP2");
const ID_BYTES = 16;
const SEALED_RECORD = "_flashkeep.sealed";
const HIDDEN = "_data";
const NONCE = 12;
const TAG = 16;
const LARGEST_PIECE = 64 * 1024 * 1024; // pieces are 4 MB; anything far beyond that is a damaged length
const RECORD = "_flashkeep.json";
// The settings phones sharing the drive agree on; not a backed-up file.
const SETTINGS = "_flashkeep.settings.json";
// The spare copy of the record, read when the record itself is damaged or gone.
const SPARE = "_flashkeep.spare.json";
const SPARE_SEALED = "_flashkeep.spare.sealed";
// The phone keeps two spares and replaces only one at a time, so one is always at rest on the drive.
const SPARES = [
  [SPARE_SEALED, SPARE],
  ["_flashkeep.spare.2.sealed", "_flashkeep.spare.2.json"],
];
const NOT_FILES = new Set([RECORD, SEALED_RECORD, SETTINGS, ...SPARES.flat()]);
const VERSIONS = "_versions";
const ENDING = ".flashkeep";
const STAMP = /^(\d{4})-(\d\d)-(\d\d) (\d\d)\.(\d\d)\.(\d\d) /;
// Folders and files computers add to a drive by themselves.
const SKIP = new Set(["System Volume Information", "$RECYCLE.BIN", ".Trashes", ".Spotlight-V100", ".fseventsd", ".TemporaryItems", ".DS_Store", "Thumbs.db", "desktop.ini"]);

class Problem extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const isSealed = (p) => p.endsWith(ENDING);
const unsealed = (p) => (isSealed(p) ? p.slice(0, -ENDING.length) : p);

/** The 32-byte key from the recovery key as written down (spaces, dashes and case don't matter). Null when it is not a whole key. */
function parseKey(text) {
  const hex = String(text ?? "").replace(/[^0-9a-fA-F]/g, "");
  return hex.length === 64 ? Buffer.from(hex, "hex") : null;
}

function describe(rel, size) {
  let shown = rel;
  let older = null;
  let olderAt = 0;
  if (rel.startsWith(`${VERSIONS}/`)) {
    const rest = rel.slice(VERSIONS.length + 1);
    const cut = rest.lastIndexOf("/");
    const m = cut > 0 ? STAMP.exec(rest.slice(cut + 1)) : null;
    shown = cut > 0 ? rest.slice(0, cut) : rest;
    older = "unknown date";
    if (m) {
      older = `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
      olderAt = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    }
  }
  // A file under a hidden name is only a meaningless id until the record, or the file itself, says what it is.
  return { disk: rel, path: unsealed(shown), sealed: isSealed(rel), size, older, olderAt, trashedAt: null, hidden: shown.startsWith(`${HIDDEN}/`) };
}

const two = (n) => String(n).padStart(2, "0");
function stampOf(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

/** The drive's own record: readable, or encrypted when the owner hides names, sizes or dates. */
async function readRecord(root, key) {
  const main = await readOne(root, key, SEALED_RECORD, RECORD);
  if (main.record || main.state === "locked") return main;
  // Damaged or gone: a spare copy the phone keeps of the record answers, when it is whole. The one written last is tried first.
  const written = (names) => Math.max(...names.map((name) => fs.statSync(path.join(root, name), { throwIfNoEntry: false })?.mtimeMs ?? -1));
  let locked = null;
  for (const [sealedName, plainName] of [...SPARES].sort((a, b) => written(b) - written(a))) {
    const spare = await readOne(root, key, sealedName, plainName);
    if (spare.record) return spare;
    if (spare.state === "locked") locked = locked ?? spare;
  }
  return locked ?? main;
}

async function readOne(root, key, sealedName, plainName) {
  const sealedFile = path.join(root, sealedName);
  if (fs.existsSync(sealedFile)) {
    // An empty list is one that was cut off while being saved: no key opens it, and the files are found by walking the drive.
    if ((await fsp.stat(sealedFile)).size === 0) return { state: "damaged", record: null };
    if (!key) return { state: "locked", record: null };
    try {
      const parts = [];
      await open(sealedFile, key, (plain) => parts.push(plain));
      const parsed = JSON.parse(Buffer.concat(parts).toString("utf8"));
      return parsed && typeof parsed === "object" ? { state: "sealed", record: parsed } : { state: "locked", record: null };
    } catch (error) {
      // Only a key that is refused leaves the list locked; a list that is cut short or changed is damaged.
      return { state: error instanceof Problem && error.code !== "key" ? "damaged" : "locked", record: null };
    }
  }
  try {
    const parsed = JSON.parse(await fsp.readFile(path.join(root, plainName), "utf8"));
    if (parsed && typeof parsed === "object") return { state: "plain", record: parsed };
  } catch {}
  return { state: "none", record: null };
}

/**
 * Everything on the drive: latest copies and older copies, found by walking the folder, so a damaged or missing
 * record loses nothing. The record adds what is in the trash and the real names of files kept under hidden names;
 * a hidden file the record does not know is asked what it is (that needs the key). One that is empty or damaged
 * cannot answer: it is marked `broken` and counted apart from the ones that only wait for the key.
 */
async function scan(root, key = null) {
  const items = [];
  let unreadable = 0;
  async function walk(rel) {
    let entries;
    try {
      entries = await fsp.readdir(path.join(root, rel), { withFileTypes: true });
    } catch {
      unreadable++;
      return;
    }
    for (const e of entries) {
      if (SKIP.has(e.name) || e.name.startsWith("._")) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(r);
      else if (e.isFile() && !NOT_FILES.has(r)) {
        try {
          items.push(describe(r, (await fsp.stat(path.join(root, r))).size));
        } catch {
          unreadable++;
        }
      }
    }
  }
  await walk("");
  const { state, record } = await readRecord(root, key);
  const latest = new Map();
  const olderOnes = new Map();
  if (record) {
    for (const [name, entry] of Object.entries(record)) {
      if (!entry || typeof entry !== "object") continue;
      latest.set(typeof entry.path === "string" ? entry.path : name, name);
      for (const v of Array.isArray(entry.versions) ? entry.versions : []) if (v && typeof v.path === "string") olderOnes.set(v.path, { name, at: v.savedAt });
    }
  }
  let nameless = 0;
  let broken = 0;
  for (const item of items) {
    const version = olderOnes.get(item.disk);
    if (latest.has(item.disk)) {
      item.path = latest.get(item.disk);
      item.hidden = false;
    } else if (version) {
      item.path = version.name;
      item.hidden = false;
      if (!item.olderAt && typeof version.at === "number") {
        item.olderAt = version.at;
        item.older = stampOf(version.at);
      }
    } else if (item.hidden && key) {
      // Not in the record (or the record is gone): the file says what it is inside its encryption.
      try {
        const about = await aboutOf(path.join(root, item.disk), key);
        if (about && typeof about.path === "string") {
          item.path = about.path;
          item.hidden = false;
          if (item.older && !item.olderAt && typeof about.at === "number") {
            item.olderAt = about.at;
            item.older = stampOf(about.at);
          }
        }
      } catch (error) {
        // The key is not at fault when the file itself is cut short or changed: say so instead of asking for the key.
        if (error instanceof Problem && error.code !== "key") item.broken = "damaged";
      }
    }
    // A hidden file with nothing in it has no name to give, whatever the key: a copy that never got written.
    if (item.hidden && item.size === 0) item.broken = "empty";
    if (item.hidden && item.broken) broken++;
    else if (item.hidden) nameless++;
    const at = record?.[item.path]?.trashedAt;
    if (typeof at === "number") item.trashedAt = at;
  }
  items.sort((a, b) => a.path.localeCompare(b.path) || (a.older ? 1 : 0) - (b.older ? 1 : 0) || b.olderAt - a.olderAt);
  items.forEach((item, i) => (item.id = i));
  return { items, record: state !== "none", recordState: state, unreadable, nameless, broken };
}

async function readFull(handle, buffer) {
  let got = 0;
  while (got < buffer.length) {
    const { bytesRead } = await handle.read(buffer, got, buffer.length - got, null);
    if (bytesRead === 0) break;
    got += bytesRead;
  }
  return got;
}

async function readPiece(input, head) {
  const got = await readFull(input, head);
  if (got === 0) return null;
  if (got < 4) throw new Problem("cut", "The file is cut short.");
  const last = head[0] >= 128;
  const n = (((head[0] & 127) << 24) | (head[1] << 16) | (head[2] << 8) | head[3]) >>> 0;
  if (n < NONCE + TAG || n > LARGEST_PIECE) throw new Problem("damaged", "The file is damaged.");
  const body = Buffer.alloc(n);
  if ((await readFull(input, body)) !== n) throw new Problem("cut", "The file is cut short.");
  return { body, last };
}

function unlock(key, body, aad) {
  const opener = crypto.createDecipheriv("aes-256-gcm", key, body.subarray(0, NONCE));
  if (aad) opener.setAAD(aad);
  opener.setAuthTag(body.subarray(body.length - TAG));
  try {
    return Buffer.concat([opener.update(body.subarray(NONCE, body.length - TAG)), opener.final()]);
  } catch {
    throw new Problem("key", "The recovery key does not open this file, or the file was damaged or changed.");
  }
}

// What ties a BKP2 piece to its file and its place: "BKP2" | file id | piece number (8 bytes) | last (1 byte).
function aadFor(id, index, last) {
  const out = Buffer.alloc(4 + ID_BYTES + 9);
  MAGIC2.copy(out, 0);
  id.copy(out, 4);
  out.writeBigUInt64BE(BigInt(index), 4 + ID_BYTES);
  out[4 + ID_BYTES + 8] = last ? 1 : 0;
  return out;
}

function parseAbout(plain) {
  try {
    const parsed = JSON.parse(plain.toString("utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Opens one encrypted file, piece by piece, handing each readable piece to `sink`. Both forms are read:
 * BKP1 (pieces sealed on their own) and BKP2 (every piece tied to its file and place, with a closing piece,
 * so a file that was cut short, reordered or mixed with another fails). `firstOnly` stops after the first piece,
 * which is enough to tell whether the key fits. Returns what a BKP2 file says about itself, null for BKP1.
 */
async function open(src, key, sink, firstOnly = false) {
  const input = await fsp.open(src, "r");
  try {
    const head = Buffer.alloc(4);
    if ((await readFull(input, head)) !== 4) throw new Problem("not-ours", "This is not a Flash Keep encrypted file.");
    if (head.equals(MAGIC)) {
      for (;;) {
        const piece = await readPiece(input, head);
        if (!piece) return null;
        if (piece.last) throw new Problem("damaged", "The file is damaged.");
        await sink(unlock(key, piece.body, null));
        if (firstOnly) return null;
      }
    }
    if (!head.equals(MAGIC2)) throw new Problem("not-ours", "This is not a Flash Keep encrypted file.");
    const id = Buffer.alloc(ID_BYTES);
    if ((await readFull(input, id)) !== ID_BYTES) throw new Problem("cut", "The file is cut short.");
    let about = {};
    let left = Infinity;
    let total = 0;
    for (let index = 0; ; index++) {
      const piece = await readPiece(input, head);
      if (!piece) throw new Problem("cut", "The file is cut short.");
      const plain = unlock(key, piece.body, aadFor(id, index, piece.last));
      if (piece.last) {
        if (index === 0 || plain.length !== 8 || plain.readBigUInt64BE(0) !== BigInt(total)) throw new Problem("damaged", "The file is damaged.");
        if ((await readFull(input, Buffer.alloc(1))) !== 0) throw new Problem("damaged", "The file has something added after its end.");
        if (left !== Infinity && left > 0) throw new Problem("cut", "The file is cut short.");
        return about;
      }
      if (index === 0) {
        about = parseAbout(plain);
        if (typeof about.size === "number") left = about.size;
        if (firstOnly) return about;
        continue;
      }
      total += plain.length;
      // Sizes may be hidden by zeros after the data: only the real length is handed on.
      const take = Math.min(plain.length, left);
      if (take > 0) await sink(take === plain.length ? plain : plain.subarray(0, take));
      left -= take;
    }
  } finally {
    await input.close().catch(() => {});
  }
}

/** What a BKP2 file says about itself (its path and when it was written). Null for a BKP1 file. */
const aboutOf = (src, key) => open(src, key, () => {}, true);

/** Decrypts one encrypted file into `dest`, which must not exist yet. Nothing is left behind when it fails. */
async function decrypt(src, dest, key) {
  const output = await fsp.open(dest, "wx");
  let total = 0;
  try {
    await open(src, key, async (plain) => {
      await output.write(plain);
      total += plain.length;
    });
  } catch (error) {
    await output.close().catch(() => {});
    await fsp.rm(dest, { force: true }).catch(() => {});
    throw error;
  }
  await output.close();
  return total;
}

/** "ok", "wrong", or "none" when the drive holds no encrypted file to try the key on. */
async function checkKey(root, items, key) {
  const tries = items.filter((i) => i.sealed).slice(0, 3).map((i) => path.join(root, i.disk));
  if (fs.existsSync(path.join(root, SEALED_RECORD))) tries.unshift(path.join(root, SEALED_RECORD));
  if (tries.length === 0) return "none";
  for (const file of tries) {
    try {
      await open(file, key, () => {}, true);
      return "ok";
    } catch {}
  }
  return "wrong";
}

/** Where a file goes under the output folder. An older copy sits beside the latest with its date in the name. */
function targetFor(item) {
  if (!item.older) return item.path;
  const cut = item.path.lastIndexOf("/");
  const dir = cut < 0 ? "" : item.path.slice(0, cut + 1);
  const base = item.path.slice(cut + 1);
  const dot = base.lastIndexOf(".");
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : "";
  return `${dir}${stem} (older copy ${item.older.replace(/:/g, ".")})${ext}`;
}

async function freeName(file) {
  const { dir, name, ext } = path.parse(file);
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? file : path.join(dir, `${name} (${n})${ext}`);
    try {
      await fsp.access(candidate);
    } catch {
      return candidate;
    }
  }
}

function isInside(root, other) {
  const rel = path.relative(path.resolve(root), path.resolve(other));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** Writes one readable copy under `outDir`, never over a file that is already there. Returns where it went. */
async function saveOne(root, item, outDir, key) {
  const dest = await freeName(path.join(outDir, ...targetFor(item).split("/")));
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const src = path.join(root, item.disk);
  if (!item.sealed) {
    await fsp.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
    return dest;
  }
  if (!key) throw new Problem("no-key", "Enter the recovery key first.");
  const part = `${dest}.part`;
  await fsp.rm(part, { force: true });
  await decrypt(src, part, key);
  await fsp.rename(part, dest);
  return dest;
}

/** Saves readable copies of many files. The output folder must be outside the drive's folder: the drive is only read. */
async function saveMany(root, items, outDir, key, onProgress) {
  if (isInside(root, outDir)) throw new Problem("inside", "Choose a folder that is not on the backup drive's folder. This app only reads the drive.");
  const failed = [];
  let done = 0;
  for (const [i, item] of items.entries()) {
    onProgress?.({ at: i, of: items.length, path: item.path });
    try {
      await saveOne(root, item, outDir, key);
      done++;
    } catch (error) {
      failed.push({ path: item.path, older: item.older, reason: error instanceof Problem ? error.message : String(error?.message ?? error) });
    }
  }
  onProgress?.({ at: items.length, of: items.length, path: "" });
  return { done, failed };
}

module.exports = { parseKey, scan, decrypt, open, aboutOf, checkKey, saveOne, saveMany, targetFor, isInside, isSealed, unsealed, Problem, RECORD };
