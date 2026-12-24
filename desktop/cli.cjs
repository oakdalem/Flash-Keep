#!/usr/bin/env node
// The same job without a window, needing only Node.js:
//   node cli.cjs <backup folder on the drive> <folder for the readable copies> [--older] [--no-trash]
// The recovery key is asked for, or read from the FLASHKEEP_KEY environment variable. The drive is only read.
"use strict";
const readline = require("node:readline/promises");
const core = require("./core.cjs");

async function main() {
  const args = process.argv.slice(2);
  const [drive, out] = args.filter((a) => !a.startsWith("--"));
  if (!drive || !out) {
    console.error("Usage: node cli.cjs <backup folder on the drive> <folder for the readable copies> [--older] [--no-trash]");
    process.exit(2);
  }
  let key = null;
  let text = process.env.FLASHKEEP_KEY;
  let { items, record, recordState } = await core.scan(drive);
  const pick = (all) => all.filter((i) => (args.includes("--older") || !i.older) && (!args.includes("--no-trash") || !i.trashedAt));
  if (pick(items).some((i) => i.sealed) || recordState === "locked") {
    if (!text) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
      text = await rl.question("Recovery key: ");
      rl.close();
    }
    key = core.parseKey(text);
    if (!key) throw new Error("That is not a whole recovery key (64 letters and digits).");
    if ((await core.checkKey(drive, items, key)) === "wrong") throw new Error("This key does not open the files on this drive.");
    // Looked at again with the key: hidden names and an encrypted record can now be read.
    ({ items, record } = await core.scan(drive, key));
  }
  const chosen = pick(items);
  console.log(`${chosen.length} files to save${record ? "" : " (no Flash Keep record here: every file in the folder is taken)"}.`);
  const result = await core.saveMany(drive, chosen, out, key, (p) => p.path && process.stderr.write(`\r${p.at + 1}/${p.of} `));
  process.stderr.write("\n");
  console.log(`Saved ${result.done} files to ${out}.`);
  for (const f of result.failed) console.error(`FAILED ${f.path}${f.older ? ` (older copy ${f.older})` : ""}: ${f.reason}`);
  process.exit(result.failed.length ? 1 : 0);
}
main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
