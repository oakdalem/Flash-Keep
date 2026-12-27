// Where to get help and the code. The app itself never goes online: these open in the phone's browser.
import { Linking } from "react-native";

export const DISCORD_URL = "https://discord.gg/WUsvExr7zG";
export const GITHUB_URL = "https://github.com/oakdalem/Flash-Keep";
/** How finished the phone app is; the computer app is stable. */
export const STAGE = "Alpha";

/** Opens a page in the browser; false when the phone has nothing to open it with. */
export async function openLink(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
