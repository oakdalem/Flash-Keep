import { Button, Label } from "@expo/ui/swift-ui";
import { buttonStyle, controlSize, foregroundStyle, frame } from "@expo/ui/swift-ui/modifiers";
import { Platform } from "react-native";

import { NativeHost } from "@/components/native";
import { useThemeColors } from "@/lib/theme";

import type { GlassButtonProps } from "./GlassButton";

// Below iOS 26 the glass styles fall back to a plain text button, so pick the bordered pair there.
const liquidGlass = parseInt(String(Platform.Version), 10) >= 26;

// NativeHost's tint fills the prominent style; `tint` overrides it for this button only.
export function GlassButton({ label, onPress, prominent, systemImage, fullWidth, tint }: GlassButtonProps) {
  const colors = useThemeColors();
  // The amber fill needs dark lettering; the system would pick white.
  const ink = prominent ? [foregroundStyle(colors.primaryForeground)] : [];
  const style = prominent ? (liquidGlass ? "glassProminent" : "borderedProminent") : liquidGlass ? "glass" : "bordered";
  const modifiers = [buttonStyle(style), controlSize("large"), ...ink];

  if (fullWidth) {
    // The frame goes on the Label: on the Button it centers a small capsule in a wide invisible frame.
    return (
      <NativeHost seedColor={tint ?? colors.primary} matchContents={{ vertical: true }} style={{ alignSelf: "stretch" }}>
        <Button onPress={onPress} modifiers={modifiers}>
          <Label title={label} systemImage={systemImage} modifiers={[frame({ maxWidth: Infinity }), ...ink]} />
        </Button>
      </NativeHost>
    );
  }
  return (
    <NativeHost seedColor={tint ?? colors.primary} matchContents>
      <Button label={label} systemImage={systemImage} onPress={onPress} modifiers={modifiers} />
    </NativeHost>
  );
}
