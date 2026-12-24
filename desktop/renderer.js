"use strict";
const $ = (id) => document.getElementById(id);
const SHOWN = 400; // rows drawn at once; search narrows a long list
let items = [];
let picked = new Set();
let keyState = "missing";
let outFolder = null;
let working = false;

const size = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`);
const plural = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
const day = (ms) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function olderLabel(stamp) {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/.exec(stamp);
  if (!m) return "Older copy";
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return `Older copy, ${d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}`;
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

function draw() {
  const list = $("list");
  const rows = visible();
  list.replaceChildren();
  if (items.length === 0 || rows.length === 0) {
    list.append(el("div", "empty", items.length === 0 ? "Choose the backup folder to see what is on the drive." : "Nothing matches."));
  }
  for (const item of rows.slice(0, SHOWN)) {
    const row = el("div", "file");
    const box = el("input");
    box.type = "checkbox";
    box.checked = picked.has(item.id);
    box.setAttribute("aria-label", `Select ${item.path}`);
    box.addEventListener("change", () => {
      if (box.checked) picked.add(item.id);
      else picked.delete(item.id);
      footer();
    });
    const cut = item.path.lastIndexOf("/");
    const name = el("div", "name");
    name.append(el("b", "", item.path.slice(cut + 1)), el("span", "", cut < 0 ? "Top of the drive" : item.path.slice(0, cut)));
    row.append(box, name);
    if (item.older) row.append(el("span", "tag", olderLabel(item.older)));
    if (item.trashedAt) row.append(el("span", "tag trash", `In trash since ${day(item.trashedAt)}`));
    row.append(el("span", "tag", item.sealed ? "Encrypted" : "Readable"), el("span", "size", size(item.size)));
    const open = el("button", "", "Open");
    open.addEventListener("click", async () => {
      if (item.sealed && keyState !== "ok") return say("Enter the recovery key first.", "bad");
      say(`Opening ${item.path}…`);
      const problem = await window.fk.open(item.id);
      say(problem ? `Could not open ${item.path}: ${problem}` : "", problem ? "bad" : "");
    });
    row.append(open);
    list.append(row);
  }
  if (rows.length > SHOWN) list.append(el("div", "more", `Showing the first ${SHOWN} of ${rows.length.toLocaleString("en-US")}. Search to narrow the list; Select all still takes all of them.`));
  $("count").textContent = items.length ? `${plural(rows.length, "file")} shown` : "";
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
    missing: ["The key you wrote down from the phone app. It is not saved on this computer.", ""],
    short: ["That is not a whole key yet: it has 64 letters and digits.", "warn"],
    unchecked: ["Looks like a whole key. Choose the drive to try it.", ""],
    ok: ["This key opens the files on this drive.", "ok"],
    wrong: ["This key does not open the files on this drive.", "bad"],
    none: ["This drive has no encrypted files, so no key is needed.", ""],
  }[keyState];
  note.textContent = text[0];
  note.className = `note ${text[1]}`;
  footer();
}

function loaded(result) {
  if (!result) return;
  items = result.items;
  picked = new Set();
  outFolder = null;
  $("showOut").hidden = true;
  if (result.key !== "missing") keyState = result.key;
  else if ($("key").value.trim() === "") keyState = "missing";
  const sealed = items.filter((i) => i.sealed && !i.older).length;
  const latest = items.filter((i) => !i.older).length;
  const note = $("driveNote");
  note.className = `note ${result.record || items.length ? "" : "warn"}`;
  const olderCount = items.length - latest;
  note.textContent =
    `${result.folder}: ${plural(latest, "file")} (${sealed.toLocaleString("en-US")} encrypted), ${olderCount.toLocaleString("en-US")} older ${olderCount === 1 ? "copy" : "copies"}` +
    (result.record ? "." : ". No Flash Keep record was found here, so every file in the folder is listed.") +
    (result.unreadable ? ` ${plural(result.unreadable, "item")} could not be read.` : "");
  say("");
  keyNote();
  draw();
}

$("choose").addEventListener("click", async () => loaded(await window.fk.chooseDrive()));

let typing;
$("key").addEventListener("input", () => {
  clearTimeout(typing);
  typing = setTimeout(async () => {
    const text = $("key").value;
    keyState = text.trim() === "" ? "missing" : await window.fk.setKey(text);
    if (text.trim() === "") await window.fk.setKey("");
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

window.fk.initial().then((result) => {
  if (result) loaded(result);
});
