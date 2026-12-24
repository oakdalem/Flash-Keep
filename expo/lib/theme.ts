import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
// Flash Keep's idea: the front of a drive enclosure. Graphite metal holds the bays, and a green LED means "safe".
// Motion verb: settle. The extra keys below (enclosure…waiting) have no CSS twin; read them with useThemeColors().
export const palette = {
  light: {
    background: "#f3f4f5",
    foreground: "#14171a",
    card: "#ffffff",
    cardForeground: "#14171a",
    primary: "#17803f",
    primaryForeground: "#ffffff",
    secondary: "#e4e6e8",
    secondaryForeground: "#14171a",
    muted: "#e4e6e8",
    mutedForeground: "#596067",
    destructive: "#c81024",
    destructiveForeground: "#ffffff",
    border: "#dcdfe2",
    input: "#e4e6e8",
    enclosure: "#1c1f21",
    enclosureRing: "#14171a14",
    tray: "#2b2f32",
    onEnclosure: "#f1f3f4",
    onEnclosureMuted: "#a8aeb4",
    led: "#3ddc6e",
    ledWaiting: "#f5b83d",
    ledOff: "#50565b",
    accent: "#17803f",
    waiting: "#8a5a00",
  },
  dark: {
    background: "#0e1011",
    foreground: "#f1f3f4",
    card: "#1a1d1f",
    cardForeground: "#f1f3f4",
    primary: "#1a8748",
    primaryForeground: "#ffffff",
    secondary: "#25292c",
    secondaryForeground: "#f1f3f4",
    muted: "#25292c",
    mutedForeground: "#a0a6ac",
    destructive: "#ff6359",
    destructiveForeground: "#140000",
    border: "#2e3336",
    input: "#25292c",
    enclosure: "#1a1d1f",
    enclosureRing: "#ffffff1f",
    tray: "#2a2e31",
    onEnclosure: "#f1f3f4",
    onEnclosureMuted: "#a8aeb4",
    led: "#3ddc6e",
    ledWaiting: "#f5b83d",
    ledOff: "#50565b",
    accent: "#4ade80",
    waiting: "#f5b83d",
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
      primary: colors.primary,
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
