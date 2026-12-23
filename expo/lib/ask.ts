import { Alert, Platform } from "react-native";

import type { Where } from "./store";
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

/** What to tell the person once it is done. */
export function deletedMessage(count: number, where: Where, photos: number): string {
  const files = count === 1 ? "1 file" : `${count} files`;
  const they = count === 1 ? "It" : "They";
  if (!where.app) return `${files} deleted from ${gallery}. ${count === 1 ? "Its backup stays" : "Their backups stay"} on your drives.`;
  const trash = `${they} ${count === 1 ? "moves" : "move"} to the trash on your drives at the next backup.`;
  return photos > 0 && !where.library ? `${files} deleted from the app. ${trash} ${Gallery} keeps ${count === 1 ? "it" : "them"}.` : `${files} deleted. ${trash}`;
}
