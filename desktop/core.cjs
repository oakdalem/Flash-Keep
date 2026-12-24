// Reads a Flash Keep backup drive and turns its files back into readable ones. No Electron here, so the same code
// runs in the desktop app, in cli.cjs and in the tests. It never writes inside the drive's folder.
// The format is described in docs/HANDOFF.md, "The on-drive format".
"use strict";
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const crypto = require("node:crypto");

const MAGIC = Buffer.from("BKP1");
const NONCE = 12;
const TAG = 16;
const LARGEST_PIECE = 64 * 1024 * 1024; // pieces are 4 MB; anything far beyond that is a damaged length
const RECORD = "_baykeep.json";
const VERSIONS = "_versions";
const ENDINGS = [".flashkeep", ".baykeep"];
const STAMP = /^(\d{4})-(\d\d)-(\d\d) (\d\d)\.(\d\d)\.(\d\d) /;
// Folders and files computers add to a drive by themselves.
const SKIP = new Set(["System Volume Information", "$RECYCLE.BIN", ".Trashes", ".Spotlight-V100", ".fseventsd", ".TemporaryItems", ".DS_Store", "Thumbs.db", "desktop.ini"]);

class Problem extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const isSealed = (p) => ENDINGS.some((e) => p.endsWith(e));
function unsealed(p) {
  const e = ENDINGS.find((x) => p.endsWith(x));
  return e ? p.slice(0, -e.length) : p;
}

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
    if (m) {
      shown = rest.slice(0, cut);
      older = `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
      olderAt = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    } else {
      older = "unknown date";
      shown = rest;
    }
  }
  return { disk: rel, path: unsealed(shown), sealed: isSealed(rel), size, older, olderAt, trashedAt: null };
}

/** Everything on the drive: latest copies and older copies. The drive's own record is only used to mark what is in the trash. */
async function scan(root) {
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
      else if (e.isFile() && r !== RECORD) {
        try {
          items.push(describe(r, (await fsp.stat(path.join(root, r))).size));
        } catch {
          unreadable++;
        }
      }
    }
  }
  await walk("");
  let record = false;
  try {
    const parsed = JSON.parse(await fsp.readFile(path.join(root, RECORD), "utf8"));
    if (parsed && typeof parsed === "object") {
      record = true;
      for (const item of items) {
        const at = parsed[item.path]?.trashedAt;
        if (typeof at === "number") item.trashedAt = at;
      }
    }
  } catch {}
  items.sort((a, b) => a.path.localeCompare(b.path) || (a.older ? 1 : 0) - (b.older ? 1 : 0) || b.olderAt - a.olderAt);
  items.forEach((item, i) => (item.id = i));
  return { items, record, unreadable };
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

/**
 * Decrypts one encrypted file, piece by piece, so a large video never sits in memory whole.
 * `dest` null only checks: with `pieces` 1 it is a quick test that the key fits.
 */
async function decrypt(src, dest, key, pieces = Infinity) {
  const input = await fsp.open(src, "r");
  let output = null;
  let total = 0;
  try {
    const head = Buffer.alloc(4);
    if ((await readFull(input, head)) !== 4 || !head.equals(MAGIC)) throw new Problem("not-ours", "This is not a Flash Keep encrypted file.");
    if (dest) output = await fsp.open(dest, "wx");
    for (let i = 0; i < pieces; i++) {
      const got = await readFull(input, head);
      if (got === 0) break;
      if (got < 4) throw new Problem("cut", "The file is cut short.");
      const n = head.readUInt32BE(0);
      if (n < NONCE + TAG || n > LARGEST_PIECE) throw new Problem("damaged", "The file is damaged.");
      const piece = Buffer.alloc(n);
      if ((await readFull(input, piece)) !== n) throw new Problem("cut", "The file is cut short.");
      const opener = crypto.createDecipheriv("aes-256-gcm", key, piece.subarray(0, NONCE));
      opener.setAuthTag(piece.subarray(n - TAG));
      let plain;
      try {
        plain = Buffer.concat([opener.update(piece.subarray(NONCE, n - TAG)), opener.final()]);
      } catch {
        throw new Problem("key", "The recovery key does not open this file, or the file is damaged.");
      }
      if (output) await output.write(plain);
      total += plain.length;
    }
  } catch (error) {
    if (output) {
      await output.close().catch(() => {});
      output = null;
      await fsp.rm(dest, { force: true }).catch(() => {});
    }
    throw error;
  } finally {
    await input.close().catch(() => {});
    if (output) await output.close();
  }
  return total;
}

/** "ok", "wrong", or "none" when the drive holds no encrypted file to try the key on. */
async function checkKey(root, items, key) {
  const tries = items.filter((i) => i.sealed).slice(0, 3);
  if (tries.length === 0) return "none";
  for (const item of tries) {
    try {
      await decrypt(path.join(root, item.disk), null, key, 1);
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

module.exports = { parseKey, scan, decrypt, checkKey, saveOne, saveMany, targetFor, isInside, isSealed, unsealed, Problem, RECORD };
