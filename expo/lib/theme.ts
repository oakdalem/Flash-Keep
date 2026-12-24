import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
// Flash Keep's colors come from its icon: graphite, the amber of the keep tower, cream. `primary` fills buttons (dark text on it);
// `accent` is the amber that is readable as text on the page; `ok` and `led` keep green for "safe".
// Motion verb: settle. The extra keys below (enclosure…waiting) have no CSS twin; read them with useThemeColors().
export const palette = {
  light: {
    background: "#faf5ea",
    foreground: "#1c1d20",
    card: "#fffdf8",
    cardForeground: "#1c1d20",
    primary: "#f7af31",
    primaryForeground: "#1c1d20",
    secondary: "#efe7d6",
    secondaryForeground: "#1c1d20",
    muted: "#efe7d6",
    mutedForeground: "#625c50",
    destructive: "#c81024",
    destructiveForeground: "#ffffff",
    border: "#e3dac6",
    input: "#efe7d6",
    enclosure: "#202125",
    enclosureRing: "#1c1d2014",
    tray: "#2e3035",
    onEnclosure: "#faf0db",
    onEnclosureMuted: "#aba99f",
    led: "#3ddc6e",
    ledWaiting: "#f7af31",
    ledOff: "#50565b",
    accent: "#8a5200",
    ok: "#17803f",
    waiting: "#8a5200",
  },
  dark: {
    background: "#16171a",
    foreground: "#f6efe0",
    card: "#242528",
    cardForeground: "#f6efe0",
    primary: "#f7af31",
    primaryForeground: "#1c1d20",
    secondary: "#2e3035",
    secondaryForeground: "#f6efe0",
    muted: "#2e3035",
    mutedForeground: "#a6a49c",
    destructive: "#ff6359",
    destructiveForeground: "#140000",
    border: "#383a40",
    input: "#2e3035",
    enclosure: "#242528",
    enclosureRing: "#ffffff1f",
    tray: "#2e3035",
    onEnclosure: "#faf0db",
    onEnclosureMuted: "#aba99f",
    led: "#3ddc6e",
    ledWaiting: "#f7af31",
    ledOff: "#50565b",
    accent: "#f7af31",
    ok: "#4ade80",
    waiting: "#f7af31",
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.accent,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
