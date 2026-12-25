import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { driveOnline, getState } from "./store";

const plugged = () => getState().drives.map((d) => (driveOnline(d) ? "1" : "0")).join("");

/**
 * Keeps a screen's drive lights true: nothing tells the app when a cable is pulled or pushed in, so the drives are
 * looked at again every few seconds and when the app comes back to the front, and the screen redraws on a change.
 */
export function useDriveWatch() {
  const [, redraw] = useState(0);
  useEffect(() => {
    let last = plugged();
    const look = () => {
      const s = getState();
      // A backup or a drive being read reports an unplugged drive itself, and must not be slowed down.
      if (s.sync || s.reading || AppState.currentState !== "active") return;
      const now = plugged();
      if (now === last) return;
      last = now;
      redraw((n) => n + 1);
    };
    const timer = setInterval(look, 3000);
    const sub = AppState.addEventListener("change", (to) => {
      if (to === "active") look();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
}
