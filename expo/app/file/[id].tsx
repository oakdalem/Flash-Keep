import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Fragment, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { useToast } from "@/components/ui/Toast";
import { restore } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { driveOnline, removeFile, stepOn, useStore, type DriveLink } from "@/lib/store";
import { filePath, formatBytes } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { hairline, radius, space, useThemeColors } from "@/lib/theme";

export default function FileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const file = s.files.find((f) => f.id === id);

  if (!file) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-margin">
        <Text className="text-muted-foreground" style={{ fontSize: 17 }}>This file is no longer in the app.</Text>
      </View>
    );
  }

  async function bringBack(drive: DriveLink, path: string, sealed: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await restore({ driveUri: drive.uri, path, sealed, name: file!.name });
      if (result === "done") toast.show({ message: "Copy saved", symbol: "checkmark.circle" });
    } catch {
      toast.show({ message: "That copy couldn't be opened. Check the drive and try again." });
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    const undo = removeFile(file!.id);
    router.back();
    toast.show({ message: "Removed from the app", action: { label: "Undo", onPress: undo } });
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ ...readable, paddingHorizontal: space.margin, paddingTop: space.stack, paddingBottom: insets.bottom + space.group }}
    >
      <View className="flex-row items-center gap-item">
        <View className="items-center justify-center bg-secondary" style={{ width: 56, height: 56, borderRadius: radius.control }}>
          <SymbolView {...symbolProps(file.kind === "photo" ? "photo" : "doc")} size={28} tintColor={c.mutedForeground} />
        </View>
        <View className="flex-1 gap-inline">
          <Text className="text-foreground" style={{ fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3 }}>
            {file.name}
          </Text>
          <Text className="text-muted-foreground" style={{ fontSize: 15, fontVariant: ["tabular-nums"] }}>
            {file.assetId ? "In your photo library" : file.path && file.path.includes("/") ? `${file.path.slice(0, file.path.lastIndexOf("/"))} · ${formatBytes(file.size)}` : formatBytes(file.size)}
          </Text>
        </View>
      </View>

      {s.drives.length === 0 ? (
        <Text className="pt-group text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
          Not on any drive yet. Add a drive to back this up.
        </Text>
      ) : null}

      {s.drives.map((drive) => {
        const entry = drive.manifest[filePath(file)];
        const step = stepOn(file, drive, s.encrypt);
        const canRestore = drive.kind === "folder" && driveOnline(drive);
        const status = !entry ? "Not on this drive yet" : step === "same" ? `Backed up ${when(entry.syncedAt)}` : "An earlier copy is here; the new one is waiting";
        return (
          <View key={drive.id} className="pt-group">
            <Text accessibilityRole="header" className="text-foreground" style={{ fontSize: 17, fontWeight: "600" }}>
              {drive.name}
            </Text>
            <Text style={{ fontSize: 15, lineHeight: 20, paddingTop: space.inline, color: step === "same" ? c.accent : c.waiting }}>{status}</Text>
            {entry?.sealed ? (
              <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>Encrypted</Text>
            ) : null}
            {entry && canRestore ? (
              <View className="items-start pt-item">
                <Quiet label="Save a readable copy" onPress={() => bringBack(drive, entry.path ?? filePath(file), !!entry.sealed)} />
              </View>
            ) : null}
            {entry && entry.versions.length > 0 ? (
              <View className="pt-inset">
                <Text className="text-muted-foreground" style={{ fontSize: 13, paddingBottom: space.inline }}>
                  {plural(entry.versions.length, "older copy").replace("copys", "copies")} kept, up to {s.keep}
                </Text>
                {entry.versions.map((v, i) => (
                  <Fragment key={v.path}>
                    {i > 0 ? <View style={{ height: hairline, backgroundColor: c.border }} /> : null}
                    <Pressable
                      disabled={!canRestore}
                      accessibilityRole={canRestore ? "button" : undefined}
                      accessibilityLabel={`Copy from ${when(v.savedAt)}${canRestore ? ", save a readable copy" : ""}`}
                      onPress={() => bringBack(drive, v.path, !!entry.sealed)}
                      className="min-h-[44px] flex-row items-center justify-between gap-item active:opacity-60"
                    >
                      <Text className="flex-1 text-foreground" style={{ fontSize: 17 }}>{when(v.savedAt)}</Text>
                      <Text className="text-muted-foreground" style={{ fontSize: 15, fontVariant: ["tabular-nums"] }}>{v.size ? formatBytes(v.size) : ""}</Text>
                      {canRestore ? <SymbolView {...symbolProps("arrow.down")} size={18} tintColor={c.accent} /> : null}
                    </Pressable>
                  </Fragment>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}

      <View className="items-start pt-pause">
        <Quiet destructive label="Remove from the app" onPress={remove} />
        <Text className="pt-stack text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
          Copies already on your drives stay there.
        </Text>
      </View>
    </ScrollView>
  );
}
