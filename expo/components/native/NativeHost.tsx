import { Host } from "@expo/ui";
import type { ComponentProps } from "react";

import { useAppColorScheme, useThemeColors } from "@/lib/theme";

type NativeHostProps = ComponentProps<typeof Host>;

/** Expo UI's Host tinted with the app's accent color (SwiftUI tint, Material palette, web stand-ins). */
export function NativeHost({
  seedColor,
  colorScheme,
  ...props
}: NativeHostProps) {
  const colors = useThemeColors();
  const scheme = useAppColorScheme();
  return (
    <Host
      seedColor={seedColor ?? colors.accent}
      colorScheme={colorScheme ?? scheme}
      {...props}
    />
  );
}
