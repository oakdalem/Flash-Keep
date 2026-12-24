// Flash Keep Decrypt: a window on a backup drive. It reads the drive and saves readable copies somewhere else.
// It never writes to the drive, never goes online, and keeps the recovery key only in memory while it is open.
"use strict";
const { app, BrowserWindow, dialog, ipcMain, shell, session } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const core = require("./core.cjs");

let win = null;
let root = null;
let items = [];
let key = null;
let busy = false;
let temp = null;

const publicItems = () => items.map(({ id, path: p, sealed, size, older, trashedAt }) => ({ id, path: p, sealed, size, older, trashedAt }));

async function load(folder) {
  const found = await core.scan(folder);
  root = folder;
  items = found.items;
  return { folder, items: publicItems(), record: found.record, unreadable: found.unreadable, key: key ? await core.checkKey(root, items, key) : "missing" };
}

ipcMain.handle("choose-drive", async () => {
  const picked = await dialog.showOpenDialog(win, { title: "Choose the backup folder on the drive", properties: ["openDirectory"] });
  if (picked.canceled || !picked.filePaths[0]) return null;
  return load(picked.filePaths[0]);
});

ipcMain.handle("set-key", async (_event, text) => {
  const parsed = core.parseKey(text);
  if (!parsed) {
    key = null;
    return "short";
  }
  key = parsed;
  return root ? core.checkKey(root, items, key) : "unchecked";
});

ipcMain.handle("save", async (_event, ids) => {
  if (busy || !root) return null;
  const chosen = ids.map((id) => items[id]).filter(Boolean);
  if (chosen.length === 0) return null;
  const picked = await dialog.showOpenDialog(win, { title: "Where should the readable copies go?", properties: ["openDirectory", "createDirectory"] });
  if (picked.canceled || !picked.filePaths[0]) return null;
  const out = picked.filePaths[0];
  busy = true;
  try {
    const result = await core.saveMany(root, chosen, out, key, (p) => win?.webContents.send("progress", p));
    return { ...result, folder: out };
  } catch (error) {
    return { done: 0, failed: [], error: String(error?.message ?? error) };
  } finally {
    busy = false;
  }
});

ipcMain.handle("show-folder", (_event, folder) => shell.openPath(folder));

ipcMain.handle("open", async (_event, id) => {
  const item = items[id];
  if (!item || !root) return "That file is no longer listed.";
  try {
    temp ??= fs.mkdtempSync(path.join(os.tmpdir(), "flashkeep-decrypt-"));
    const copy = await core.saveOne(root, item, fs.mkdtempSync(path.join(temp, "f-")), key);
    return await shell.openPath(copy);
  } catch (error) {
    return String(error?.message ?? error);
  }
});

ipcMain.handle("initial", async () => {
  if (process.env.FLASHKEEP_KEY) key = core.parseKey(process.env.FLASHKEEP_KEY);
  const at = process.argv.indexOf("--drive");
  const folder = at > 0 ? process.argv[at + 1] : null;
  return folder && fs.existsSync(folder) ? load(folder) : null;
});

function createWindow() {
  win = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 720,
    minHeight: 520,
    title: "Flash Keep Decrypt",
    backgroundColor: "#16181b",
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, "index.html"));
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  // For checking the window without a person: FLASHKEEP_SHOT=<file.png> saves a picture of it and quits.
  if (process.env.FLASHKEEP_SHOT) {
    win.webContents.once("did-finish-load", () =>
      setTimeout(async () => {
        fs.writeFileSync(process.env.FLASHKEEP_SHOT, (await win.webContents.capturePage()).toPNG());
        app.quit();
      }, 2500),
    );
  }
}

app.whenReady().then(() => {
  // Nothing in this app needs the network: every request that is not one of its own files is refused.
  session.defaultSession.webRequest.onBeforeRequest((details, done) => done({ cancel: !details.url.startsWith("file:") && !details.url.startsWith("devtools:") }));
  createWindow();
});
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => {
  // Readable copies made by "Open" are removed again.
  if (temp) fs.rmSync(temp, { recursive: true, force: true });
});
