"use strict";
const $ = (id) => document.getElementById(id);
const SHOWN = 400; // files drawn at once in one folder; search narrows a long one
let items = [];
let picked = new Set();
// Folders shown open, by path. A search shows every folder it finds something in.
let opened = new Set();
let keyState = "missing";
let outFolder = null;
let working = false;
let canRemember = false;
let remembered = false;

const size = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`);
const plural = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
// Dates and times follow the region this computer is set to (order of day and month, 12 or 24 hours), in English
// like the rest of the window. Unset or unknown, the browser's own default is used.
let region;
function useRegion(tag) {
  try {
    const place = new Intl.Locale(tag).maximize().region;
    region = place ? Intl.DateTimeFormat.supportedLocalesOf(`en-${place}`)[0] : undefined;
  } catch {
    region = undefined;
  }
}
const day = (ms) => new Date(ms).toLocaleDateString(region, { month: "short", day: "numeric", year: "numeric" });

function olderLabel(stamp) {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/.exec(stamp);
  if (!m) return "Older copy";
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return `Older copy, ${d.toLocaleString(region, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}`;
}

function visible() {
  const q = $("search").value.trim().toLowerCase();
  const older = $("showOlder").checked;
  const trash = $("showTrash").checked;
  return items.filter((i) => (older || !i.older) && (trash || !i.trashedAt) && (!q || i.path.toLowerCase().includes(q)));
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const HIDDEN_FOLDER = "Hidden names";
// Hidden files with nothing readable in them: left by a copy that was cut short, not waiting for a key.
const BROKEN_FOLDER = "Empty or damaged";
const groupOf = (item) => (item.broken ? BROKEN_FOLDER : HIDDEN_FOLDER);

/** What stands in for the name of a file whose real name could not be read, and why. */
function unknownName(item) {
  if (item.broken === "empty") return "Empty file: nothing was written here, so there is nothing to open";
  if (item.broken) return "Damaged file: it was cut short or changed, so it cannot be opened";
  return keyState === "ok" ? "Hidden name: this recovery key does not open this file" : "Hidden name: enter the recovery key to see what this is";
}

/** The files to show, as folders holding folders and files, each folder knowing everything under it. */
function tree(rows) {
  const top = { path: "", folders: new Map(), files: [], all: [], size: 0 };
  for (const item of rows) {
    const parts = item.hidden ? [groupOf(item)] : item.path.split("/").slice(0, -1);
    let at = top;
    at.all.push(item);
    at.size += item.size;
    for (const part of parts) {
      let next = at.folders.get(part);
      if (!next) at.folders.set(part, (next = { name: part, path: at.path ? `${at.path}/${part}` : part, folders: new Map(), files: [], all: [], size: 0 }));
      at = next;
      at.all.push(item);
      at.size += item.size;
    }
    at.files.push(item);
  }
  return top;
}

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

function fileRow(item, depth) {
  const row = el("div", "file");
  row.style.setProperty("--depth", depth);
  const box = el("input");
  box.type = "checkbox";
  box.checked = picked.has(item.id);
  box.setAttribute("aria-label", `Select ${item.path}`);
  box.addEventListener("change", () => {
    if (box.checked) picked.add(item.id);
    else picked.delete(item.id);
    draw();
  });
  const name = el("span", item.hidden ? "name unknown" : "name", item.hidden ? unknownName(item) : item.path.slice(item.path.lastIndexOf("/") + 1));
  name.title = item.hidden ? "" : item.path;
  row.append(box, name);
  if (item.older) row.append(el("span", "tag", olderLabel(item.older)));
  if (item.trashedAt) row.append(el("span", "tag trash", `In trash since ${day(item.trashedAt)}`));
  if (!item.sealed) row.append(el("span", "tag", "Not encrypted"));
  row.append(el("span", "size", size(item.size)));
  const open = el("button", "", "Open");
  open.disabled = !!item.broken;
  open.addEventListener("click", async () => {
    if (item.sealed && keyState !== "ok") return say("Enter the recovery key first.", "bad");
    say(`Opening ${item.path}…`);
    const problem = await window.fk.open(item.id);
    say(problem ? `Could not open ${item.path}: ${problem}` : "", problem ? "bad" : "");
  });
  row.append(open);
  return row;
}

function folderRows(list, node, depth, searching) {
  for (const folder of [...node.folders.values()].sort(byName)) {
    const isOpen = searching || opened.has(folder.path);
    const row = el("div", "folder");
    row.style.setProperty("--depth", depth);
    const twist = el("button", "twist", isOpen ? "▾" : "▸");
    twist.setAttribute("aria-expanded", String(isOpen));
    twist.setAttribute("aria-label", `${isOpen ? "Close" : "Open"} the folder ${folder.path}`);
    const box = el("input");
    box.type = "checkbox";
    const chosen = folder.all.filter((i) => picked.has(i.id)).length;
    box.checked = chosen === folder.all.length;
    box.indeterminate = chosen > 0 && chosen < folder.all.length;
    box.setAttribute("aria-label", `Select everything in ${folder.path}`);
    box.addEventListener("click", (event) => event.stopPropagation());
    box.addEventListener("change", () => {
      for (const item of folder.all) {
        if (box.checked) picked.add(item.id);
        else picked.delete(item.id);
      }
      draw();
    });
    const name = el("span", "fname", folder.name);
    name.title = folder.path;
    row.append(twist, box, name, el("span", "meta", plural(folder.all.length, "file")), el("span", "size", size(folder.size)));
    row.addEventListener("click", () => {
      if (searching) return;
      if (opened.has(folder.path)) opened.delete(folder.path);
      else opened.add(folder.path);
      draw();
    });
    list.append(row);
    if (isOpen) folderRows(list, folder, depth + 1, searching);
  }
  for (const item of node.files.slice(0, SHOWN)) list.append(fileRow(item, depth));
  if (node.files.length > SHOWN) {
    const more = el("div", "more", `Showing the first ${SHOWN} of ${plural(node.files.length, "file")} here. Search to narrow the list; ticking the folder still takes all of them.`);
    more.style.setProperty("--depth", depth);
    list.append(more);
  }
}

function everyFolder(node, out = []) {
  for (const folder of node.folders.values()) {
    out.push(folder.path);
    everyFolder(folder, out);
  }
  return out;
}

function draw() {
  const list = $("list");
  const rows = visible();
  const top = tree(rows);
  const folders = everyFolder(top);
  const searching = $("search").value.trim() !== "";
  const scroll = list.scrollTop;
  list.replaceChildren();
  if (items.length === 0 || rows.length === 0) {
    list.append(el("div", "empty", items.length === 0 ? "Choose the backup folder to see what is on the drive." : "Nothing matches."));
  }
  folderRows(list, top, 0, searching);
  list.scrollTop = scroll;
  $("count").textContent = items.length ? `${plural(rows.length, "file")} in ${plural(folders.length, "folder")}` : "";
  const allOpen = folders.length > 0 && folders.every((f) => opened.has(f));
  $("unfold").textContent = allOpen ? "Close all folders" : "Open all folders";
  $("unfold").disabled = searching || folders.length === 0;
  footer();
}

function say(text, kind = "") {
  $("status").textContent = text;
  $("status").className = `status ${kind}`;
}

function footer() {
  const chosen = items.filter((i) => picked.has(i.id));
  const needsKey = chosen.some((i) => i.sealed) && keyState !== "ok";
  $("save").disabled = working || chosen.length === 0 || needsKey;
  $("save").textContent = chosen.length ? `Save readable copies of ${plural(chosen.length, "file")}…` : "Save readable copies…";
  if (!working && chosen.length && needsKey) say("Enter the recovery key to save encrypted files.", "bad");
  $("led").className = `led ${keyState === "ok" ? "on" : ""}`;
}

function keyNote() {
  const note = $("keyNote");
  const text = {
    missing: [remembered ? "Using the key saved on this computer. Choose the drive to try it." : "The key you wrote down from the phone app.", ""],
    short: ["That is not a whole key yet: it has 64 letters and digits.", "warn"],
    unchecked: ["Looks like a whole key. Choose the drive to try it.", ""],
    ok: ["This key opens the files on this drive.", "ok"],
    wrong: ["This key does not open the files on this drive.", "bad"],
    none: ["This drive has no encrypted files, so no key is needed.", ""],
  }[keyState];
  note.textContent = text[0];
  note.className = `note ${text[1]}`;
  if (remembered && keyState === "ok") note.textContent += " It is remembered on this computer.";
  rememberNote();
  footer();
}

function rememberNote() {
  $("remember").disabled = !canRemember;
  $("remember").checked = remembered;
  $("forget").hidden = !remembered;
  $("key").placeholder = remembered && $("key").value.trim() === "" ? "Using the key saved on this computer" : "A1B2 C3D4 … (64 letters and digits)";
  $("rememberLabel").title = $("forget").title = !canRemember
    ? "This computer has no secure key store, so the key can't be saved here. It is forgotten when you close the app."
    : remembered
      ? "Saved in this computer's own key store, encrypted. Anyone who can sign in to your account here can open your drives."
      : "Tick to keep the key in this computer's own key store. Unticked, it is forgotten when you close the app.";
}

function loaded(result) {
  if (!result) return;
  items = result.items;
  picked = new Set();
  // A drive with a single folder at its top shows that folder open; more than one start closed, as an overview.
  const tops = new Set(items.map((i) => (i.hidden ? groupOf(i) : i.path.includes("/") ? i.path.slice(0, i.path.indexOf("/")) : null)).filter(Boolean));
  if (opened.size === 0 && tops.size === 1) opened = new Set(tops);
  outFolder = null;
  $("showOut").hidden = true;
  if (result.key !== "missing") keyState = result.key;
  else if ($("key").value.trim() === "") keyState = "missing";
  const sealed = items.filter((i) => i.sealed && !i.older).length;
  const latest = items.filter((i) => !i.older).length;
  const note = $("driveNote");
  note.className = `note ${result.record || items.length ? "" : "warn"}`;
  const olderCount = items.length - latest;
  $("drivePath").textContent = result.folder;
  $("drivePath").title = result.folder;
  note.textContent =
    `${plural(latest, "file")} (${sealed.toLocaleString("en-US")} encrypted), ${olderCount.toLocaleString("en-US")} older ${olderCount === 1 ? "copy" : "copies"}` +
    (result.recordState === "locked"
      ? ". This drive's list is encrypted: enter the recovery key to see names and the trash."
      : result.recordState === "damaged"
        ? ". This drive's list of files is empty or damaged, so the files were found by reading the drive itself: nothing shows as trash. Rechecking the drive in the phone app rebuilds the list."
      : result.record
        ? "."
        : ". No Flash Keep record was found here, so every file in the folder is listed.") +
    (result.nameless && result.recordState !== "locked" ? ` ${plural(result.nameless, "file")} with a hidden name could not be identified.` : "") +
    (result.broken ? ` ${plural(result.broken, "file")} on the drive ${result.broken === 1 ? "is" : "are"} empty or damaged, left by a copy that was cut short.` : "") +
    (result.unreadable ? ` ${plural(result.unreadable, "item")} could not be read.` : "");
  say("");
  keyNote();
  draw();
}

$("choose").addEventListener("click", async () => {
  const result = await window.fk.chooseDrive();
  if (result) opened = new Set();
  loaded(result);
});

let typing;
$("key").addEventListener("input", () => {
  clearTimeout(typing);
  typing = setTimeout(async () => {
    const text = $("key").value;
    if (text.trim() === "") {
      // An emptied field leaves a remembered key in use.
      if (!remembered) {
        await window.fk.setKey("");
        keyState = "missing";
      }
      return keyNote();
    }
    const answer = await window.fk.setKey(text);
    if (typeof answer === "string") keyState = answer;
    else {
      loaded(answer.drive);
      keyState = answer.state;
    }
    // A remembered key is replaced by the one just typed, once it is a whole key that is not known to be wrong.
    if (remembered && keyState !== "short" && keyState !== "wrong") remembered = await window.fk.remember(true);
    keyNote();
  }, 250);
});

for (const id of ["search", "showOlder", "showTrash"]) $(id).addEventListener("input", draw);
$("all").addEventListener("click", () => {
  for (const item of visible()) picked.add(item.id);
  draw();
});
$("none").addEventListener("click", () => {
  picked = new Set();
  draw();
});
$("unfold").addEventListener("click", () => {
  const folders = everyFolder(tree(visible()));
  opened = folders.every((f) => opened.has(f)) ? new Set() : new Set(folders);
  draw();
});

$("save").addEventListener("click", async () => {
  const ids = items.filter((i) => picked.has(i.id)).map((i) => i.id);
  working = true;
  footer();
  say("Choose where the readable copies go…");
  const result = await window.fk.save(ids);
  working = false;
  if (!result) say("");
  else if (result.error) say(result.error, "bad");
  else {
    outFolder = result.folder;
    $("showOut").hidden = false;
    const failed = result.failed.length;
    say(
      failed
        ? `Saved ${plural(result.done, "file")} to ${result.folder}. ${plural(failed, "file")} failed, first: ${result.failed[0].path} (${result.failed[0].reason})`
        : `Saved ${plural(result.done, "file")} to ${result.folder}.`,
      failed ? "bad" : "ok",
    );
  }
  footer();
});
$("showOut").addEventListener("click", () => outFolder && window.fk.showFolder(outFolder));
window.fk.onProgress((p) => {
  if (working && p.path) say(`Saving ${(p.at + 1).toLocaleString("en-US")} of ${p.of.toLocaleString("en-US")}: ${p.path}`);
});

$("remember").addEventListener("change", async () => {
  if ($("remember").checked) {
    if (keyState === "missing" || keyState === "short" || keyState === "wrong") {
      say("Enter the whole recovery key first, then tick this.", "bad");
      remembered = false;
    } else remembered = await window.fk.remember(true);
  } else {
    await window.fk.remember(false);
    remembered = false;
  }
  keyNote();
});
$("forget").addEventListener("click", async () => {
  const drive = await window.fk.forgetKey();
  remembered = false;
  $("key").value = "";
  keyState = "missing";
  if (drive) loaded(drive);
  keyNote();
  say("The key was removed from this computer.");
});

for (const name of ["discord", "github", "sponsors"]) $(name).onclick = () => window.fk.openLink(name);

window.fk.initial().then((result) => {
  useRegion(result.region);
  canRemember = result.canRemember;
  remembered = result.remembered;
  if (result.hasKey) keyState = "unchecked";
  if (result.drive) loaded(result.drive);
  keyNote();
});
