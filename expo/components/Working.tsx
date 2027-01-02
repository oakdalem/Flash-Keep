import type { ReactNode } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { cn } from "@/lib/utils";
import { hairline, useThemeColors } from "@/lib/theme";

/** A spinner beside what the app is doing, shown for as long as a step on a drive or on the phone runs. */
export function Working({ label, children, className }: { label: string; children?: ReactNode; className?: string }) {
  const c = useThemeColors();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} className={cn("gap-stack rounded-card bg-card p-inset", className)} style={{ borderWidth: hairline, borderColor: c.border }}>
      <View className="min-h-[44px] flex-row items-center gap-stack">
        <ActivityIndicator color={c.primary} />
        <Text className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] }}>{label}</Text>
      </View>
      {children}
    </View>
  );
}
