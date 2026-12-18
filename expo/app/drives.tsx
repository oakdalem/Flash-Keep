import { useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { Stepper, Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { encryptionAvailable, foldersAvailable, recoveryKey } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { behind, chooseDrive, clearExamples, driveOnline, removeDrive, runSummary, setEncrypt, setKeep, useStore } from "@/lib/store";
import { hairline, space, useThemeColors } from "@/lib/theme";

function Heading({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="pb-item pt-group text-foreground" style={{ fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3 }}>
      {children}
    </Text>
  );
}

export default function DrivesScreen() {
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [key, setKey] = useState<string | null>(null);

  async function add(replace?: string) {
    try {
      await chooseDrive(replace);
    } catch {
      toast.show({ message: "That folder couldn't be opened. Try again." });
    }
  }

  async function showKey() {
    try {
      const value = await recoveryKey();
      if (value) setKey(value);
      else toast.show({ message: "Encryption isn't available in this version of the app yet" });
    } catch {
      toast.show({ message: "The key couldn't be read. Try again." });
    }
  }

  const line = <View style={{ height: hairline, backgroundColor: c.border }} />;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ ...readable, paddingHorizontal: space.margin, paddingBottom: insets.bottom + space.group }}
    >
      <Text className="pt-stack text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
        Every drive gets its own full copy of your backup. Plug one in, choose a folder on it once, and it catches up each time you back up.
      </Text>

      <View className="pt-inset">
        {s.drives.map((drive, i) => {
          const online = driveOnline(drive);
          const missing = behind(s, drive);
          const status =
            drive.kind === "practice"
              ? missing ? `${plural(missing, "file")} behind` : "Up to date"
              : !online
                ? "Not plugged in"
                : missing ? `${plural(missing, "file")} behind` : "Up to date";
          return (
            <View key={drive.id}>
              {i > 0 ? line : null}
              <View className="min-h-[64px] flex-row items-center gap-item py-stack">
                <View className="flex-1 gap-[2px]">
                  <Text className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>{drive.name}</Text>
                  <Text style={{ fontSize: 15, lineHeight: 20, color: status === "Up to date" ? c.accent : online ? c.waiting : c.mutedForeground }}>{status}</Text>
                </View>
                {drive.kind === "folder" && !online ? <Quiet label="Find it" onPress={() => add(drive.id)} /> : null}
                <Quiet
                  destructive
                  label="Remove"
                  onPress={() => {
                    const undo = removeDrive(drive.id);
                    toast.show({ message: `${drive.name} removed`, action: { label: "Undo", onPress: undo } });
                  }}
                />
              </View>
            </View>
          );
        })}
        <View className="items-start pt-item">
          <Quiet label={foldersAvailable ? "Add a drive" : "Add a practice drive"} onPress={() => add()} />
          {!foldersAvailable ? (
            <Text className="pt-stack text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
              Real drives can only be chosen on your iPhone. A practice drive writes nothing.
            </Text>
          ) : null}
        </View>
        {s.example ? (
          <View className="flex-row items-center justify-between pt-inset">
            <Text className="flex-1 text-muted-foreground" style={{ fontSize: 15 }}>These drives are examples</Text>
            <Quiet label="Clear" onPress={clearExamples} />
          </View>
        ) : null}
      </View>

      <Heading>File history</Heading>
      <Stepper
        label="Older copies kept"
        detail="When a file changes, its earlier copy stays on the drive."
        value={s.keep}
        min={0}
        max={50}
        onChange={setKeep}
      />

      <Heading>Encryption</Heading>
      <Toggle
        label="Encrypt backups"
        detail={encryptionAvailable ? "Files on your drives can only be opened with this phone's key." : "Not available in this version of the app yet."}
        value={s.encrypt}
        onChange={(on) => {
          setEncrypt(on);
          if (!on) setKey(null);
        }}
      />
      {s.encrypt ? (
        <View className="pt-inset">
          {key ? (
            <View className="rounded-card bg-card p-inset" style={{ borderWidth: hairline, borderColor: c.border }}>
              <Text selectable className="text-foreground" style={{ fontSize: 17, lineHeight: 26, fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontVariant: ["tabular-nums"] }}>
                {key}
              </Text>
            </View>
          ) : (
            <View className="items-start">
              <Quiet label="Show recovery key" onPress={showKey} />
            </View>
          )}
          <Text className="pt-stack text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
            Write this key down and keep it somewhere safe. Without it, the encrypted copies cannot be opened by anyone.
          </Text>
        </View>
      ) : null}

      {s.log.length > 0 ? (
        <>
          <Heading>Recent backups</Heading>
          {s.log.slice(0, 8).map((run, i) => (
            <View key={run.at}>
              {i > 0 ? line : null}
              <View className="min-h-[52px] justify-center gap-[2px] py-stack">
                <Text className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>{when(run.at)}</Text>
                <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>{runSummary(run)}</Text>
              </View>
            </View>
          ))}
        </>
      ) : null}

      <Text className="pt-pause text-center text-muted-foreground" style={{ fontSize: 15, fontWeight: "700", letterSpacing: 3 }}>
        BAYKEEP
      </Text>
    </ScrollView>
  );
}
