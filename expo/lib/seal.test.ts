import { expect, test } from "bun:test";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { padme, readAbout, sealStream, unsealStream, WrongKey, type Box } from "./seal";

// Stands in for the phone's AES-256-GCM, in the same layout: nonce (12) + data + tag (16).
export function nodeBox(key: Uint8Array): Box {
  return {
    random: (n) => new Uint8Array(randomBytes(n)),
    seal: async (plain, aad) => {
      const nonce = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", key, nonce);
      c.setAAD(aad);
      return new Uint8Array(Buffer.concat([nonce, c.update(plain), c.final(), c.getAuthTag()]));
    },
    open: async (sealed, aad) => {
      const d = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
      if (aad) d.setAAD(aad);
      d.setAuthTag(sealed.subarray(sealed.length - 16));
      return new Uint8Array(Buffer.concat([d.update(sealed.subarray(12, sealed.length - 16)), d.final()]));
    },
  };
}

const reader = (data: Uint8Array) => {
  let at = 0;
  return { readBytes: (n: number) => data.subarray(at, (at += Math.min(n, data.length - at))) };
};
const writer = () => {
  const parts: Uint8Array[] = [];
  return { writeBytes: (b: Uint8Array) => void parts.push(new Uint8Array(b)), bytes: () => new Uint8Array(Buffer.concat(parts)) };
};

const key = new Uint8Array(randomBytes(32));
const box = nodeBox(key);

async function seal(data: Uint8Array, options: { pad?: boolean; chunk?: number; size?: number | null } = {}, about = { path: "Photos/a.jpg", at: 5 }) {
  const out = writer();
  await sealStream(reader(data), out, box, about, { chunk: options.chunk ?? 16, pad: options.pad, size: options.size === null ? undefined : data.length });
  return out.bytes();
}
async function open(sealed: Uint8Array, with_ = box) {
  const out = writer();
  const about = await unsealStream(reader(sealed), out, with_);
  return { about, data: out.bytes() };
}

// The pieces of a sealed file: where each starts and how long it is, header included.
function pieces(sealed: Uint8Array) {
  const out: { at: number; length: number }[] = [];
  for (let at = 20; at < sealed.length; ) {
    const n = (((sealed[at] & 127) << 24) | (sealed[at + 1] << 16) | (sealed[at + 2] << 8) | sealed[at + 3]) >>> 0;
    out.push({ at, length: 4 + n });
    at += 4 + n;
  }
  return out;
}
const cut = (b: Uint8Array, p: { at: number; length: number }) => b.subarray(p.at, p.at + p.length);

test("a file comes back byte for byte, with what it says about itself, at every size around a piece", async () => {
  for (const n of [0, 1, 15, 16, 17, 32, 100]) {
    const data = new Uint8Array(randomBytes(n));
    const { about, data: back } = await open(await seal(data));
    expect(Buffer.from(back).equals(Buffer.from(data))).toBe(true);
    expect(about).toEqual({ path: "Photos/a.jpg", at: 5, size: n });
  }
  // Names in any script survive the trip.
  const named = { path: "Photos/Été à Conakry 🌴/写真 №1.heic", at: 5 };
  const sealed = await seal(new Uint8Array(randomBytes(40)), {}, named);
  expect(await readAbout(reader(sealed), box)).toEqual({ ...named, size: 40 });
  // A source whose size is not known ahead is read to its end.
  const unsized = await open(await seal(new Uint8Array([1, 2, 3]), { size: null }));
  expect([...unsized.data]).toEqual([1, 2, 3]);
});

test("a file that was cut short, had a piece dropped, moved or changed, or a piece from another file, does not open", async () => {
  const data = new Uint8Array(randomBytes(70));
  const sealed = await seal(data);
  const p = pieces(sealed); // note, 5 data pieces, the last piece
  expect(p).toHaveLength(7);
  const head = sealed.subarray(0, 20);
  const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

  // Cut off after the third data piece, and with the closing piece gone.
  await expect(open(sealed.subarray(0, p[4].at))).rejects.toThrow();
  await expect(open(sealed.subarray(0, p[6].at))).rejects.toThrow();
  // The closing piece kept but a data piece dropped.
  await expect(open(join(head, cut(sealed, p[0]), cut(sealed, p[1]), ...p.slice(3).map((x) => cut(sealed, x))))).rejects.toThrow();
  // Two data pieces swapped.
  await expect(open(join(head, cut(sealed, p[0]), cut(sealed, p[2]), cut(sealed, p[1]), ...p.slice(3).map((x) => cut(sealed, x))))).rejects.toThrow();
  // One bit changed.
  const flipped = new Uint8Array(sealed);
  flipped[p[2].at + 20] ^= 1;
  await expect(open(flipped)).rejects.toThrow();
  // The same place in another file sealed with the same key.
  const other = await seal(new Uint8Array(randomBytes(70)));
  const q = pieces(other);
  await expect(open(join(head, cut(sealed, p[0]), cut(other, q[1]), ...p.slice(2).map((x) => cut(sealed, x))))).rejects.toThrow();
  // Something added after the end.
  await expect(open(join(sealed, new Uint8Array([0])))).rejects.toThrow();
  // Another key.
  await expect(open(sealed, nodeBox(new Uint8Array(randomBytes(32))))).rejects.toThrow();
  // Only another key is called a wrong key: a file cut short or damaged later on says so itself.
  await expect(open(sealed, nodeBox(new Uint8Array(randomBytes(32))))).rejects.toBeInstanceOf(WrongKey);
  await expect(open(sealed.subarray(0, 10))).rejects.not.toBeInstanceOf(WrongKey);
  await expect(open(sealed.subarray(0, sealed.length - 5))).rejects.not.toBeInstanceOf(WrongKey);
  // And the untouched file still opens.
  expect(Buffer.from((await open(sealed)).data).equals(Buffer.from(data))).toBe(true);
});

test("with sizes hidden the copy is padded to a rounded length and still comes back exact", async () => {
  expect(padme(0)).toBe(0);
  expect(padme(1)).toBe(1);
  expect(padme(9)).toBe(10);
  expect(padme(1_000_000)).toBe(1_015_808);
  for (const n of [1000, 123_456, 5_000_000, 3_000_000_000]) {
    expect(padme(n)).toBeGreaterThanOrEqual(n);
    expect(padme(n) / n).toBeLessThan(1.12);
  }
  // Two files of different sizes that round to the same length give copies of the same size.
  const a = await seal(new Uint8Array(randomBytes(1001)), { pad: true, chunk: 64 }, { path: "a", at: 1 });
  const b = await seal(new Uint8Array(randomBytes(1020)), { pad: true, chunk: 64 }, { path: "b", at: 1 });
  expect(padme(1001)).toBe(padme(1020));
  expect(a.length).toBe(b.length);
  const data = new Uint8Array(randomBytes(1001));
  expect(Buffer.from((await open(await seal(data, { pad: true, chunk: 64 }))).data).equals(Buffer.from(data))).toBe(true);
});

test("files written before the change (BKP1) still open", async () => {
  const data = new Uint8Array(randomBytes(50));
  const parts = [Buffer.from("BKP1")];
  for (let at = 0; at < data.length; at += 16) {
    const nonce = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, nonce);
    const body = Buffer.concat([nonce, c.update(data.subarray(at, at + 16)), c.final(), c.getAuthTag()]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    parts.push(len, body);
  }
  const { about, data: back } = await open(new Uint8Array(Buffer.concat(parts)));
  expect(about).toBeNull();
  expect(Buffer.from(back).equals(Buffer.from(data))).toBe(true);
});
