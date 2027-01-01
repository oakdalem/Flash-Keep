import { Alert, Platform } from "react-native";

import { answerDriveSettings, checkDriveSettings, type Where } from "./store";
import { Gallery, gallery, galleryDeleteNote } from "./words";

/**
 * Asks where library photos should be deleted from. Files that are not in the photo library have one place only,
 * so nothing is asked for them. Null when the person backs out.
 */
export function askWhere(count: number, photos: number, unsaved: number): Promise<Where | null> {
  if (photos === 0 || Platform.OS === "web") return Promise.resolve({ app: true, library: true });
  return new Promise((resolve) => {
    const what = photos === count ? (count === 1 ? "this photo" : `these ${count} photos`) : `${count} files, ${photos} of them in ${gallery}`;
    const lines = [
      `From the app: the copies on your drives go to the trash at the next backup, and ${gallery} keeps them.`,
      `From ${gallery} only: they leave this phone and the backup on your drives stays.`,
      galleryDeleteNote,
      unsaved > 0 ? `${unsaved === 1 ? "1 is" : `${unsaved} are`} not on any drive yet.` : "",
    ].filter(Boolean);
    Alert.alert(
      `Delete ${what}?`,
      lines.join("\n\n"),
      [
        { text: "From the app only", onPress: () => resolve({ app: true, library: false }) },
        { text: `From ${gallery} only`, onPress: () => resolve({ app: false, library: true }) },
        { text: "From both", style: "destructive", onPress: () => resolve({ app: true, library: true }) },
        // Android shows three buttons at most; tapping outside cancels there.
        ...(Platform.OS === "ios" ? [{ text: "Cancel", style: "cancel" as const, onPress: () => resolve(null) }] : []),
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/**
 * Asked when files another phone deleted are removed from this phone too: should the photos among them also leave Photos?
 * True to delete them from Photos, false to keep them there, null when the person backs out. Nothing is asked without photos.
 */
export function askPhotosToo(count: number, photos: number): Promise<boolean | null> {
  if (photos === 0 || Platform.OS === "web") return Promise.resolve(false);
  return new Promise((resolve) => {
    const one = photos === 1;
    const what = photos === count ? (one ? "this photo" : `these ${photos} photos`) : `${count} files, ${photos} of them in ${gallery}`;
    Alert.alert(
      `Remove ${what}?`,
      `${count === 1 ? "It leaves" : "They leave"} the app and ${count === 1 ? "stays" : "stay"} in the trash on the drive. Should ${one ? "the photo" : "the photos"} also be deleted from ${gallery} on this phone?${galleryDeleteNote ? ` ${galleryDeleteNote}` : ""}`,
      [
        { text: `Keep in ${gallery}`, onPress: () => resolve(false) },
        { text: `Delete from ${gallery} too`, style: "destructive", onPress: () => resolve(true) },
        ...(Platform.OS === "ios" ? [{ text: "Cancel", style: "cancel" as const, onPress: () => resolve(null) }] : []),
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/**
 * Asked before a backup when the drive carries settings that differ from this phone's.
 * True to use the drive's settings on this phone, false to put this phone's on the drive, null when the person backs out.
 */
export function askSettings(drive: string, lines: readonly string[]): Promise<boolean | null> {
  if (Platform.OS === "web") return Promise.resolve(false);
  return new Promise((resolve) => {
    Alert.alert(
      `${drive} has different settings`,
      `This drive and this phone are set differently:\n\n${lines.join("\n")}\n\nPhones that share a drive should use the same settings. Your choice is saved on the drive and on this phone; settings that already match are left alone.`,
      [
        { text: "Use the drive's settings", onPress: () => resolve(true) },
        { text: "Keep this phone's settings", onPress: () => resolve(false) },
        ...(Platform.OS === "ios" ? [{ text: "Cancel", style: "cancel" as const, onPress: () => resolve(null) }] : []),
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/**
 * Asked when a drive being added carries the id of a drive already on the list.
 * "same" when it is that drive, "new" when it is another drive that should get its own id, null when the person backs out.
 */
export function askSameId(known: string): Promise<"same" | "new" | null> {
  if (Platform.OS === "web") return Promise.resolve("same");
  return new Promise((resolve) => {
    Alert.alert(
      `Is this ${known}?`,
      `This drive carries the same ID as ${known}. If it is a different drive, it gets an ID of its own so the two can be told apart. Nothing else on the drive changes.`,
      [
        { text: `Yes, it is ${known}`, onPress: () => resolve("same") },
        { text: "No, a different drive", onPress: () => resolve("new") },
        ...(Platform.OS === "ios" ? [{ text: "Cancel", style: "cancel" as const, onPress: () => resolve(null) }] : []),
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/**
 * Asked when Choose again under a drive is given a drive that is not it: a blank one, or one with an ID of its own.
 * "new" adds it as a drive of its own, "replace" lets that row take it over, null when the person backs out.
 */
export function askRelink(row: string, blank: boolean): Promise<"new" | "replace" | null> {
  if (Platform.OS === "web") return Promise.resolve("replace");
  return new Promise((resolve) => {
    Alert.alert(
      `This doesn't look like ${row}`,
      `${blank ? "This drive has no Flash Keep ID yet" : `This drive carries a different ID than ${row}`}. Add it as a new drive and ${row} stays on the list as it is. Replace ${row} only if this is that drive: it keeps the name and history, and takes what is on this drive as its backup.`,
      [
        { text: "Add as a new drive", onPress: () => resolve("new") },
        { text: `Replace ${row}`, onPress: () => resolve("replace") },
        ...(Platform.OS === "ios" ? [{ text: "Cancel", style: "cancel" as const, onPress: () => resolve(null) }] : []),
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/**
 * Asked when a folder being added, or the photo library, still holds files that were deleted in the app earlier.
 * True to bring them back, false to leave them out (also when the person backs out); everything else is added either way.
 */
export function askBringBack(count: number, from: "folder" | "photos" = "folder"): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(true);
  return new Promise((resolve) => {
    const one = count === 1;
    const photos = from === "photos";
    const thing = photos ? (one ? "photo" : "photos") : one ? "file" : "files";
    Alert.alert(
      photos ? `You removed ${count} ${thing} from the app` : `You deleted ${count} ${thing} in this folder from the app`,
      `${one ? "It is" : "They are"} still ${photos ? "on this phone" : "in the folder"}. Leave out: ${one ? "it stays" : "they stay"} out of your backup. Bring back: ${one ? "it is" : "they are"} backed up again. ${photos ? "Every other photo is" : "Everything else in the folder is"} added either way.`,
      [
        { text: "Leave out", onPress: () => resolve(false) },
        { text: "Bring back", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Asked when a drive's list of files is empty or cut off: true to make the list again from the files on the drive. */
export function askRebuild(drive: string): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(false);
  return new Promise((resolve) => {
    Alert.alert(
      `${drive}'s list of files is damaged`,
      `The list this drive keeps of its files is empty or was cut off while it was being saved. Your backed-up files are still on the drive. Flash Keep can make the list again by reading them, which takes a while on a full drive. Files that were in this drive's trash come back as ordinary files.`,
      [
        { text: "Rebuild the list", onPress: () => resolve(true) },
        { text: "Not now", style: "cancel", onPress: () => resolve(false) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * Run when a drive is chosen, before every backup and after Recheck the drive (then for that drive, `id`): asks about any
 * setting the drive holds differently, then saves the answer on the drive and on this phone.
 * "cancel" when the person backed out, "failed" when the drive couldn't be written.
 */
export async function settleDriveSettings(id?: string): Promise<"ok" | "cancel" | "failed"> {
  const question = await checkDriveSettings(id);
  if (!question) return "ok";
  const useDrive = await askSettings(question.drive, question.lines);
  if (useDrive === null) return "cancel";
  return (await answerDriveSettings(question, useDrive)) ? "ok" : "failed";
}

/** What to tell the person once it is done. */
export function deletedMessage(count: number, where: Where, photos: number): string {
  const files = count === 1 ? "1 file" : `${count} files`;
  const they = count === 1 ? "It" : "They";
  if (!where.app) return `${files} deleted from ${gallery}. ${count === 1 ? "Its backup stays" : "Their backups stay"} on your drives.`;
  const trash = `${they} ${count === 1 ? "moves" : "move"} to the trash on your drives at the next backup.`;
  return photos > 0 && !where.library ? `${files} deleted from the app. ${trash} ${Gallery} keeps ${count === 1 ? "it" : "them"}.` : `${files} deleted. ${trash}`;
}
