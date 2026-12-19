import { expect, test } from "bun:test";

import { listFiles } from "./browse";

const row = (path: string, step: "new" | "same" = "same") => ({ file: { id: path, name: path.split("/").pop()!, path }, step });
const rows = [row("Photos/IMG_1.HEIC"), row("Photos/IMG_2.HEIC", "new"), row("Trip/Day 1/map.pdf"), row("notes.txt")];

test("folders stay closed until opened, with loose files beneath", () => {
  const closed = listFiles(rows, "", new Set());
  expect(closed.map((i) => i.key)).toEqual(["folder:Photos", "folder:Trip/Day 1", "notes.txt"]);
  expect(closed[0]).toMatchObject({ count: 2, waiting: 1, open: false });
  const opened = listFiles(rows, "", new Set(["Photos"]));
  expect(opened.map((i) => i.key)).toEqual(["folder:Photos", "Photos/IMG_1.HEIC", "Photos/IMG_2.HEIC", "folder:Trip/Day 1", "notes.txt"]);
});

test("a search finds files inside closed folders, by name or folder", () => {
  expect(listFiles(rows, " img_2 ", new Set()).map((i) => i.key)).toEqual(["Photos/IMG_2.HEIC"]);
  expect(listFiles(rows, "trip", new Set()).map((i) => i.key)).toEqual(["Trip/Day 1/map.pdf"]);
});
