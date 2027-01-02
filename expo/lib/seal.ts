// How an encrypted file is laid out, free of any phone API so it can be tested and matched by the desktop app.
// The cipher is always the platform's own AES-256-GCM, handed in as a `Box`; nothing here does cryptography itself.
//
// BKP2 (written now):  "BKP2" | 16 random bytes (the file's id) | pieces
//   piece = [4 bytes, big-endian: top bit set on the last piece, the rest is the length][nonce | data | tag]
//   piece 0      a small JSON note about the file (its path, when it was written, its real size)
//   pieces 1..n  the file's data, up to 4 MB each; zero padding may follow the data when sizes are hidden
//   last piece   8 bytes, big-endian: how many data bytes came before it, padding included
//   Every piece is sealed with additional authenticated data "BKP2" | id | piece number (8 bytes) | last (1 byte),
//   so a piece that is moved, dropped, taken from another file, or a file that is cut short, fails to open.
// BKP1 (read only):    "BKP1" | pieces of [4-byte length][nonce | data | tag], nothing tying a piece to its place.

export const CHUNK = 4 * 1024 * 1024;
const LARGEST = 64 * 1024 * 1024;
const MAGIC1 = [66, 75, 80, 49];
const MAGIC2 = [66, 75, 80, 50];
const ID_BYTES = 16;
const OVERHEAD = 28; // nonce 12 + tag 16

export type Source = { readBytes(length: number): Promise<Uint8Array> | Uint8Array };
export type Sink = { writeBytes(bytes: Uint8Array): Promise<void> | void };
/** The platform's AES-256-GCM: `seal` returns nonce + data + tag; `aad` is authenticated with the piece but not stored. */
export type Box = {
  seal(plain: Uint8Array, aad: Uint8Array): Promise<Uint8Array>;
  open(sealed: Uint8Array, aad: Uint8Array | null): Promise<Uint8Array>;
  random(length: number): Uint8Array;
};
/** What an encrypted file says about itself, readable only with the key. */
export type About = { path?: string; at?: number; size?: number };

/**
 * Padmé (Nikitin et al., "Reducing Metadata Leakage from Encrypted Files and Communication with PURBs", 2019):
 * rounds a length up so that at most about 12% is added and only a handful of bits of the real size show.
 */
export function padme(length: number): number {
  if (length < 2) return length;
  const e = Math.floor(Math.log2(length));
  const s = Math.floor(Math.log2(e)) + 1;
  const unit = 2 ** Math.max(0, e - s);
  return Math.ceil(length / unit) * unit;
}

// Text to bytes and back, written out because not every phone runtime has TextEncoder and TextDecoder.
function utf8(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}

function fromUtf8(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    const extra = b < 0x80 ? 0 : b < 0xe0 ? 1 : b < 0xf0 ? 2 : 3;
    let c = extra === 0 ? b : b & (0x3f >> extra);
    for (let k = 1; k <= extra; k++) c = (c << 6) | (bytes[i + k] & 63);
    out += String.fromCodePoint(c);
    i += extra + 1;
  }
  return out;
}

const same = (a: Uint8Array, b: readonly number[]) => a.length === b.length && b.every((v, i) => a[i] === v);

async function readExact(source: Source, length: number): Promise<Uint8Array> {
  const first = await source.readBytes(length);
  if (first.length >= length || first.length === 0) return first;
  const out = new Uint8Array(length);
  out.set(first);
  let got = first.length;
  while (got < length) {
    const more = await source.readBytes(length - got);
    if (more.length === 0) break;
    out.set(more, got);
    got += more.length;
  }
  return got === length ? out : out.subarray(0, got);
}

function u64(n: number): Uint8Array {
  const out = new Uint8Array(8);
  let rest = n;
  for (let i = 7; i >= 0; i--) {
    out[i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  return out;
}

const fromU64 = (b: Uint8Array) => b.reduce((n, v) => n * 256 + v, 0);

function aad(id: Uint8Array, index: number, last: boolean): Uint8Array {
  const out = new Uint8Array(4 + ID_BYTES + 9);
  out.set(MAGIC2);
  out.set(id, 4);
  out.set(u64(index), 4 + ID_BYTES);
  out[4 + ID_BYTES + 8] = last ? 1 : 0;
  return out;
}

/**
 * Encrypts a file as BKP2. `size` is the source's length when known; with `pad` the data is filled out with zeros
 * to a rounded length (needs `size`), so the size of the copy on the drive says little about the file.
 */
export async function sealStream(source: Source, sink: Sink, box: Box, about: About = {}, options: { size?: number; pad?: boolean; chunk?: number } = {}): Promise<void> {
  const chunk = options.chunk ?? CHUNK;
  const id = box.random(ID_BYTES);
  const head = new Uint8Array(4 + ID_BYTES);
  head.set(MAGIC2);
  head.set(id, 4);
  await sink.writeBytes(head);
  let index = 0;
  const piece = async (plain: Uint8Array, last: boolean) => {
    const sealed = await box.seal(plain, aad(id, index++, last));
    const n = sealed.length;
    await sink.writeBytes(new Uint8Array([((n >>> 24) & 127) | (last ? 128 : 0), (n >>> 16) & 255, (n >>> 8) & 255, n & 255]));
    await sink.writeBytes(sealed);
  };
  const size = options.size;
  await piece(utf8(JSON.stringify(size === undefined ? about : { ...about, size })), false);
  let written = 0;
  if (size === undefined) {
    for (;;) {
      const data = await readExact(source, chunk);
      if (data.length === 0) break;
      await piece(data, false);
      written += data.length;
    }
  } else {
    const total = options.pad ? padme(size) : size;
    let read = 0;
    while (written < total) {
      const want = Math.min(chunk, total - written);
      const take = Math.min(want, size - read);
      let data: Uint8Array = take > 0 ? await readExact(source, take) : new Uint8Array(0);
      if (data.length !== take) throw new Error("the file changed while it was being read");
      read += take;
      if (take < want) {
        const filled = new Uint8Array(want);
        filled.set(data);
        data = filled;
      }
      await piece(data, false);
      written += want;
    }
    if ((await source.readBytes(1)).length > 0) throw new Error("the file changed while it was being read");
  }
  await piece(u64(written), true);
}

async function readPiece(source: Source): Promise<{ body: Uint8Array; last: boolean } | null> {
  const head = await readExact(source, 4);
  if (head.length === 0) return null;
  if (head.length < 4) throw new Error("the encrypted file is cut short");
  const last = head[0] >= 128;
  const n = (((head[0] & 127) << 24) | (head[1] << 16) | (head[2] << 8) | head[3]) >>> 0;
  if (n < OVERHEAD || n > LARGEST) throw new Error("the encrypted file is damaged");
  const body = await readExact(source, n);
  if (body.length !== n) throw new Error("the encrypted file is cut short");
  return { body, last };
}

async function start(source: Source): Promise<{ version: 1 } | { version: 2; id: Uint8Array }> {
  const magic = await readExact(source, 4);
  if (same(magic, MAGIC1)) return { version: 1 };
  if (!same(magic, MAGIC2)) throw new Error("not a Flash Keep file");
  const id = await readExact(source, ID_BYTES);
  if (id.length !== ID_BYTES) throw new Error("the encrypted file is cut short");
  return { version: 2, id };
}

/** Thrown when the very first piece of a file does not open: the key is not the one the file was locked with. */
export class WrongKey extends Error {}

const firstOpen = async (box: Box, body: Uint8Array, extra: Uint8Array | null) => {
  try {
    return await box.open(body, extra);
  } catch {
    throw new WrongKey("the key does not open this file");
  }
};

/** Decrypts a BKP1 or BKP2 file. Returns what the file says about itself (nothing for BKP1). Throws when anything is missing, moved or changed. */
export async function unsealStream(source: Source, sink: Sink, box: Box): Promise<About | null> {
  const opened = await start(source);
  if (opened.version === 1) {
    let first = true;
    for (;;) {
      const piece = await readPiece(source);
      if (!piece) return null;
      if (piece.last) throw new Error("the encrypted file is damaged");
      await sink.writeBytes(first ? await firstOpen(box, piece.body, null) : await box.open(piece.body, null));
      first = false;
    }
  }
  let about: About = {};
  let left = Infinity;
  let total = 0;
  for (let index = 0; ; index++) {
    const piece = await readPiece(source);
    if (!piece) throw new Error("the encrypted file is cut short");
    const extra = aad(opened.id, index, piece.last);
    const plain = index === 0 ? await firstOpen(box, piece.body, extra) : await box.open(piece.body, extra);
    if (piece.last) {
      if (index === 0 || plain.length !== 8 || fromU64(plain) !== total) throw new Error("the encrypted file is damaged");
      if ((await source.readBytes(1)).length > 0) throw new Error("the encrypted file is damaged");
      if (left !== Infinity && left > 0) throw new Error("the encrypted file is cut short");
      return about;
    }
    if (index === 0) {
      about = parseAbout(plain);
      if (typeof about.size === "number") left = about.size;
      continue;
    }
    total += plain.length;
    const take = Math.min(plain.length, left);
    if (take > 0) await sink.writeBytes(take === plain.length ? plain : plain.subarray(0, take));
    left -= take;
  }
}

function parseAbout(plain: Uint8Array): About {
  try {
    const parsed = JSON.parse(fromUtf8(plain));
    return parsed && typeof parsed === "object" ? (parsed as About) : {};
  } catch {
    return {};
  }
}

/**
 * What an encrypted file says about itself, reading only its first piece. Null for a BKP1 file, which says nothing.
 * Throws `WrongKey` when the key is refused, and another error when the file is empty, cut short or not a Flash Keep file.
 */
export async function readAbout(source: Source, box: Box): Promise<About | null> {
  const opened = await start(source);
  if (opened.version === 1) return null;
  const piece = await readPiece(source);
  if (!piece || piece.last) throw new Error("the encrypted file is damaged");
  return parseAbout(await firstOpen(box, piece.body, aad(opened.id, 0, false)));
}
