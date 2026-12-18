// Browser twin of device.ts: files come from the browser's picker and there is no plugged-in drive to choose.
export const photosAvailable = true;
export const foldersAvailable = false;

async function fingerprint(file) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function choose(accept, kind) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    if (accept) input.accept = accept;
    input.onchange = async () => {
      const out = [];
      for (const file of Array.from(input.files ?? [])) {
        out.push({
          name: file.name,
          sourceUri: URL.createObjectURL(file),
          size: file.size,
          hash: await fingerprint(file),
          kind: kind ?? (file.type.startsWith("image/") || file.type.startsWith("video/") ? "photo" : "file"),
        });
      }
      resolve(out);
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export const pickFiles = () => choose("", undefined);
export const pickPhotos = () => choose("image/*,video/*", "photo");
export const keepLocal = async (picked) => picked.sourceUri;
export const localUri = (_name, storedUri) => storedUri;
export const forgetLocal = () => {};
export const pickDrive = async () => null;
export const driveReachable = () => false;
export const openDrive = () => {
  throw new Error("No drive access here");
};

export const encryptionAvailable = true;
export const encryptionKey = async () => "practice";
export const recoveryKey = async () => {
  let saved = localStorage.getItem("baykeep.key");
  if (!saved) {
    saved = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("baykeep.key", saved);
  }
  return saved.toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
};
export const restore = async () => "canceled";
