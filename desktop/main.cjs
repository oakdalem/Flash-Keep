// Flash Keep Decrypt: a window on a backup drive. It reads the drive and saves readable copies somewhere else.
// It never writes to the drive and never goes online. The recovery key stays in memory only, unless the person asks
// for it to be remembered: then it is kept encrypted by the computer's own key store (Keychain, Windows DPAPI, or the
// Linux keyring) through Electron's safeStorage, never as readable text.
"use strict";
const { app, BrowserWindow, dialog, ipcMain, shell, session, safeStorage } = require("electron");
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


const publicItemsWith = () => items.map(({ id, path: p, sealed, size, older, trashedAt, hidden, broken }) => ({ id, path: p, sealed, size, older, trashedAt, hidden, broken }));

async function load(folder) {
  const found = await core.scan(folder, key);
  root = folder;
  items = found.items;
  return { folder, items: publicItemsWith(), record: found.record, recordState: found.recordState, nameless: found.nameless, broken: found.broken, unreadable: found.unreadable, key: key ? await core.checkKey(root, items, key) : "missing" };
}

// Where a remembered key lives: encrypted by the computer's key store, in this app's own settings folder.
const keyFile = () => path.join(app.getPath("userData"), "recovery-key.bin");
function canRemember() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return false;
    // On Linux without a keyring Electron falls back to a fixed password, which protects nothing: refused.
    return process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text";
  } catch {
    return false;
  }
}
function forget() {
  fs.rmSync(keyFile(), { force: true });
}
function remember() {
  if (!key || !canRemember()) return false;
  fs.mkdirSync(path.dirname(keyFile()), { recursive: true });
  fs.writeFileSync(keyFile(), safeStorage.encryptString(key.toString("hex")), { mode: 0o600 });
  return true;
}
function recall() {
  try {
    if (!canRemember() || !fs.existsSync(keyFile())) return false;
    const parsed = core.parseKey(safeStorage.decryptString(fs.readFileSync(keyFile())));
    if (parsed) key = parsed;
    return !!parsed;
  } catch {
    return false;
  }
}

ipcMain.handle("remember", (_event, on) => {
  if (on) return remember();
  forget();
  return false;
});
ipcMain.handle("forget-key", () => {
  forget();
  key = null;
  return root ? load(root) : null;
});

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
  if (!root) return "unchecked";
  // Looked at again with the key: hidden names and an encrypted record can now be read.
  const drive = await load(root);
  return { state: drive.key, drive };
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

// The only three pages the window can ask for. They open in the person's own browser; the app itself stays offline.
const LINKS = { discord: "https://discord.gg/WUsvExr7zG", github: "https://github.com/oakdalem/FlashKeep", sponsors: "https://github.com/sponsors/oakdalem" };
ipcMain.handle("open-link", (_event, name) => (Object.hasOwn(LINKS, name) ? shell.openExternal(LINKS[name]) : undefined));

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
  const remembered = recall();
  if (process.env.FLASHKEEP_KEY) key = core.parseKey(process.env.FLASHKEEP_KEY);
  const at = process.argv.indexOf("--drive");
  const folder = at > 0 ? process.argv[at + 1] : null;
  return { region: app.getSystemLocale(), canRemember: canRemember(), remembered, hasKey: !!key, drive: folder && fs.existsSync(folder) ? await load(folder) : null };
});

function createWindow() {
  win = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 720,
    minHeight: 520,
    title: "Flash Keep Decrypt",
    backgroundColor: "#16171a",
    icon: path.join(__dirname, "icon.png"),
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
