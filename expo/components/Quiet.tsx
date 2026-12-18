import { Pressable, Text } from "react-native";

import { useThemeColors } from "@/lib/theme";

/** A small secondary action: a neutral fill with the accent as its label. */
export function Quiet({ label, onPress, destructive }: { label: string; onPress: () => void; destructive?: boolean }) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-[44px] items-center justify-center rounded-control bg-secondary px-4 active:opacity-70"
    >
      <Text style={{ fontSize: 15, fontWeight: "600", color: destructive ? c.destructive : c.accent }}>{label}</Text>
    </Pressable>
  );
}
