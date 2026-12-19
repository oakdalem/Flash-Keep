import { expect, test } from "bun:test";

import { chooseForRestore, listFiles, restoreFolders } from "./browse";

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

test("a bulk restore takes only the chosen types and folders", () => {
  const paths = ["Photos/IMG_1.HEIC", "Photos/clip.MOV", "Trip/map.pdf", "notes.txt", "Trip/photo.jpg", "data.bin"];
  expect(chooseForRestore(paths, new Set(["photos", "videos", "documents", "other"] as const), new Set())).toEqual(paths);
  expect(chooseForRestore(paths, new Set(["photos"] as const), new Set())).toEqual(["Photos/IMG_1.HEIC", "Trip/photo.jpg"]);
  expect(chooseForRestore(paths, new Set(["photos", "documents"] as const), new Set(["Trip"]))).toEqual(["Photos/IMG_1.HEIC", "notes.txt"]);
  expect(restoreFolders(paths, new Set(["documents"] as const))).toEqual([{ folder: "", count: 1 }, { folder: "Trip", count: 1 }]);
});
