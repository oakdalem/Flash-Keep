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

export type FileType = "photos" | "videos" | "documents" | "other";
export const FILE_TYPES: readonly { type: FileType; label: string }[] = [
  { type: "photos", label: "Photos" },
  { type: "videos", label: "Videos" },
  { type: "documents", label: "Documents" },
  { type: "other", label: "Other" },
];

export function fileType(name: string): FileType {
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
  if (/^(jpe?g|png|heic|heif|gif|webp|tiff?|raw|dng|bmp)$/.test(ext)) return "photos";
  if (/^(mov|mp4|m4v|avi|mkv)$/.test(ext)) return "videos";
  if (/^(pdf|docx?|xlsx?|pptx?|txt|rtf|csv|md|pages|numbers|key)$/.test(ext)) return "documents";
  return "other";
}

/** What a bulk restore brings back: the latest copy of every file of a chosen type, outside the folders left out. */
export function chooseForRestore(paths: readonly string[], types: ReadonlySet<FileType>, skipFolders: ReadonlySet<string>): string[] {
  return paths.filter((path) => types.has(fileType(path)) && !skipFolders.has(folderOf(path)));
}

/** Folders on a drive with how many files of the chosen types each holds; "" is files in no folder. */
export function restoreFolders(paths: readonly string[], types: ReadonlySet<FileType>): { folder: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const path of paths) if (types.has(fileType(path))) counts.set(folderOf(path), (counts.get(folderOf(path)) ?? 0) + 1);
  return [...counts.entries()].map(([folder, count]) => ({ folder, count })).sort((a, b) => a.folder.localeCompare(b.folder));
}
