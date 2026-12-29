// Where to get help, the code, and where to donate. The app itself never goes online: these open in the phone's browser.
import { Linking } from "react-native";

export const DISCORD_URL = "https://discord.gg/WUsvExr7zG";
export const GITHUB_URL = "https://github.com/oakdalem/FlashKeep";
export const SPONSORS_URL = "https://github.com/sponsors/oakdalem";
/** How finished the phone app is. The version number says the same: 0.0.x alpha, 0.1.x beta, 1.0 stable. */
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
