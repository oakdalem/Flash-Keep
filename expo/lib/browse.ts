// How the main list is laid out, free of any phone API: folders that open in place, loose files beneath, and search.
import { filePath, type Step } from "./sync";

type Row = { file: { id: string; name: string; path?: string }; step: Step };

export type Listed<T> =
  | { type: "folder"; key: string; name: string; count: number; waiting: number; open: boolean }
  | { type: "file"; key: string; row: T; inFolder: boolean };

const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

/** A search shows every match in one flat list. Without one, folders come first by name, each closed until opened. */
export function listFiles<T extends Row>(rows: readonly T[], query: string, open: ReadonlySet<string>): Listed<T>[] {
  const q = query.trim().toLowerCase();
  if (q) {
    return rows
      .filter((r) => filePath(r.file).toLowerCase().includes(q))
      .map((row) => ({ type: "file", key: row.file.id, row, inFolder: false }));
  }
  const folders = new Map<string, T[]>();
  const loose: T[] = [];
  for (const row of rows) {
    const folder = folderOf(filePath(row.file));
    if (!folder) loose.push(row);
    else if (folders.has(folder)) folders.get(folder)!.push(row);
    else folders.set(folder, [row]);
  }
  const out: Listed<T>[] = [];
  for (const name of [...folders.keys()].sort((a, b) => a.localeCompare(b))) {
    const inside = folders.get(name)!;
    const isOpen = open.has(name);
    out.push({ type: "folder", key: `folder:${name}`, name, count: inside.length, waiting: inside.filter((r) => r.step !== "same").length, open: isOpen });
    if (isOpen) for (const row of inside) out.push({ type: "file", key: row.file.id, row, inFolder: true });
  }
  for (const row of loose) out.push({ type: "file", key: row.file.id, row, inFolder: false });
  return out;
}
