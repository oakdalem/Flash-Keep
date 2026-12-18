import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

import { innerRadius, radius, space, useAppColorScheme, useThemeColors } from "@/lib/theme";

export type Bay = { id: string; name: string; light: "ok" | "waiting" | "off"; selected: boolean };

const INSET = space.item;

function Led({ light, busy }: { light: Bay["light"]; busy: boolean }) {
  const c = useThemeColors();
  const glow = useSharedValue(1);
  useEffect(() => {
    if (busy && light !== "off") glow.value = withRepeat(withTiming(0.25, { duration: 520 }), -1, true);
    else {
      cancelAnimation(glow);
      glow.value = withTiming(1, { duration: 200 });
    }
  }, [busy, light, glow]);
  const style = useAnimatedStyle(() => ({ opacity: glow.value }));
  const color = light === "ok" ? c.led : light === "waiting" ? c.ledWaiting : c.ledOff;
  return (
    <Animated.View
      style={[
        { width: 8, height: 8, borderRadius: 4, backgroundColor: color, shadowColor: color, shadowOpacity: light === "off" ? 0 : 0.9, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
        style,
      ]}
    />
  );
}

/** The front of a drive enclosure: one bay per drive, its light saying whether that drive is up to date. */
export function Enclosure({ bays, busy, headline, detail, onSelect }: { bays: Bay[]; busy: boolean; headline: string; detail?: string; onSelect: (id: string) => void }) {
  const c = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const describe = (b: Bay) => `${b.name}: ${b.light === "ok" ? "up to date" : b.light === "waiting" ? "waiting for files" : "not plugged in"}`;
  return (
    <View
      style={{
        backgroundColor: c.enclosure,
        borderRadius: radius.card,
        padding: INSET,
        borderWidth: 1,
        borderColor: c.enclosureRing,
        shadowColor: c.foreground,
        shadowOpacity: dark ? 0 : 0.18,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        elevation: dark ? 0 : 4,
      }}
    >
      {bays.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.stack }}>
          {bays.map((bay, i) => (
            <Pressable
              key={bay.id}
              accessibilityRole="button"
              accessibilityState={{ selected: bay.selected }}
              accessibilityLabel={`${describe(bay)}${bay.selected ? ", the next backup goes here" : ""}`}
              disabled={busy}
              onPress={() => onSelect(bay.id)}
              className="active:opacity-70"
              style={{
                flexGrow: 1,
                flexBasis: "30%",
                minHeight: 76,
                justifyContent: "space-between",
                backgroundColor: c.tray,
                borderRadius: innerRadius(radius.card, INSET),
                borderWidth: 1.5,
                borderColor: bay.selected ? c.led : c.tray,
                padding: 10,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Led light={bay.light} busy={busy && bay.selected} />
                <Text style={{ fontSize: 13, color: c.onEnclosureMuted, fontVariant: ["tabular-nums"] }}>{i + 1}</Text>
              </View>
              <Text numberOfLines={1} style={{ fontSize: 13, color: c.onEnclosure, opacity: bay.selected ? 1 : 0.6 }}>
                {bay.name}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={{ paddingHorizontal: space.inline, paddingTop: bays.length > 0 ? space.inset : space.inline, paddingBottom: space.inline, gap: space.inline }}>
        <Text style={{ fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3, color: c.onEnclosure }}>{headline}</Text>
        {detail ? <Text style={{ fontSize: 15, lineHeight: 20, color: c.onEnclosureMuted }}>{detail}</Text> : null}
      </View>
    </View>
  );
}
