import { useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useToast } from "@/components/ui/Toast";
import { restore } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { driveOnline, useStore } from "@/lib/store";
import { baseName } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { hairline, space, useThemeColors } from "@/lib/theme";

/** Everything one drive holds, whether or not it is still in the app: where a lost phone's files are got back. */
export default function DriveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const drive = s.drives.find((d) => d.id === id);
  const rows = useMemo(
    () => Object.entries(drive?.manifest ?? {}).map(([path, entry]) => ({ path, entry })).sort((a, b) => a.path.localeCompare(b.path)),
    [drive?.manifest],
  );

  if (!drive) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-margin">
        <Text className="text-muted-foreground" style={{ fontSize: 17 }}>This drive was removed.</Text>
      </View>
    );
  }
  const canRestore = drive.kind === "folder" && driveOnline(drive);

  async function save(path: string, diskPath: string, sealed: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await restore({ driveUri: drive!.uri, path: diskPath, sealed, name: baseName(path) });
      if (result === "done") toast.show({ message: "Copy saved", symbol: "checkmark.circle" });
    } catch {
      toast.show({ message: "That copy couldn't be opened. Check the drive and the recovery key." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FlatList
      className="flex-1 bg-background"
      data={rows}
      keyExtractor={(r) => r.path}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ ...readable, flexGrow: 1, paddingBottom: insets.bottom + space.group }}
      ListHeaderComponent={
        <View className="gap-inline px-margin pb-item pt-stack">
          <Text accessibilityRole="header" className="text-foreground" style={{ fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3 }}>
            {drive.name}
          </Text>
          <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
            {rows.length === 0
              ? "Nothing has been backed up to this drive yet."
              : `${plural(rows.length, "file")}${drive.lastSyncAt ? `, last backup ${when(drive.lastSyncAt)}` : ""}. ${
                  canRestore ? "Tap one to save a readable copy." : drive.kind === "folder" ? "Plug the drive in to save copies from it." : ""
                }`}
          </Text>
        </View>
      }
      ItemSeparatorComponent={() => <View style={{ height: hairline, marginLeft: space.margin, backgroundColor: c.border }} />}
      renderItem={({ item }) => {
        const folder = item.path.includes("/") ? item.path.slice(0, item.path.lastIndexOf("/")) : "";
        const older = item.entry.versions.length;
        const second = [folder, older ? `${older} older` : ""].filter(Boolean).join(", ");
        return (
          <Pressable
            disabled={!canRestore}
            accessibilityRole={canRestore ? "button" : undefined}
            onPress={() => save(item.path, item.entry.path ?? item.path, !!item.entry.sealed)}
            className="min-h-[52px] flex-row items-center gap-item px-margin py-stack active:bg-secondary"
          >
            <View className="flex-1 gap-[2px]">
              <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>
                {baseName(item.path)}
              </Text>
              {second ? (
                <Text numberOfLines={1} className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>{second}</Text>
              ) : null}
            </View>
            {canRestore ? <SymbolView {...symbolProps("arrow.down")} size={18} tintColor={c.accent} /> : null}
          </Pressable>
        );
      }}
    />
  );
}
