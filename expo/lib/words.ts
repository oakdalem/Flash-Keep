// Words that differ between phones, so every screen says the same thing.
import { Platform } from "react-native";

const android = Platform.OS === "android";

/** What the phone's own photo app is called in the middle of a sentence. */
export const gallery = android ? "the gallery" : "Photos";
/** The same, starting a sentence. */
export const Gallery = android ? "The gallery" : "Photos";
/** Android deletes library photos for good; an iPhone keeps them in Recently Deleted. */
export const galleryDeleteNote = android ? "Photos deleted from the gallery are gone for good." : "";
/** Shown when the chosen folder is somewhere files can't be written by name (Android). */
export const wrongPlace = "That place can't be used. In the picker, open the menu, tap the drive or the phone's storage, and choose a folder there.";
