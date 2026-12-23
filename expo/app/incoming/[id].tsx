import { useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { useToast } from "@/components/ui/Toast";
import { previewCopy } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { addFromDrive, driveOnline, driveOnly, useStore } from "@/lib/store";
import { baseName, newestCopy } from "@/lib/sync";
import { hairline, space, useThemeColors } from "@/lib/theme";
import { gallery } from "@/lib/words";

/** Files a drive holds that this phone does not, such as ones backed up from another phone, and the way to add them here. */
export default function IncomingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const drive = s.drives.find((d) => d.id === id);
  const paths = useMemo(() => (drive ? driveOnly(s, drive) : []), [drive, s.files, s.deleted]);

  if (!drive) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-margin">
        <Text className="text-muted-foreground" style={{ fontSize: 17 }}>This drive was removed.</Text>
      </View>
    );
  }
  const usable = driveOnline(drive);
  const canOpen = drive.kind === "folder" && usable;
  const busy = progress !== null;

  async function add(which: string[]) {
    if (busy || which.length === 0) return;
    setProgress({ done: 0, total: which.length, name: "" });
    const result = await addFromDrive(drive!.id, which, (done, name) => setProgress({ done, total: which.length, name }));
    setProgress(null);
    toast.show({
      message: !result
        ? "The drive couldn't be read. Check that it is plugged in."
        : result.failed === 0
          ? `${plural(result.added, "file")} added to this phone.`
          : `${plural(result.added, "file")} added. ${plural(result.failed, "file")} couldn't be: check the drive, that this phone has the same recovery key, and that the app may add to ${gallery}.`,
      symbol: result && result.failed === 0 ? "checkmark.circle" : undefined,
    });
  }

  async function open(path: string) {
    if (busy) return;
    const copy = newestCopy(path, drive!.manifest[path]);
    if (!copy) return;
    toast.show({ message: "Getting it from the drive…" });
    try {
      const shown = await previewCopy({ driveUri: drive!.uri, path: copy.path, sealed: copy.sealed, name: baseName(path) });
      if (shown !== "shown") toast.show({ message: "This kind of file can't be shown here. Add it to this phone to open it." });
    } catch {
      toast.show({ message: "That copy couldn't be opened. Check the drive and the recovery key." });
    }
  }

  return (
    <FlatList
      className="flex-1 bg-background"
      data={paths}
      keyExtractor={(p) => p}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ ...readable, flexGrow: 1, paddingBottom: insets.bottom + space.group }}
      ListHeaderComponent={
        <View className="gap-inline px-margin pb-item pt-stack">
          <Text accessibilityRole="header" className="text-foreground" style={{ fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3 }}>
            {drive.name}
          </Text>
          <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
            {paths.length === 0
              ? "Everything on this drive is on this phone too. Files in the drive's trash are not counted."
              : `${plural(paths.length, "file")} on this drive ${paths.length === 1 ? "isn't" : "aren't"} on this phone: backed up from another phone, or taken off this one. Adding puts photos and videos into ${gallery} and other files into the app. Nothing on the drive is rewritten.${
                  usable ? "" : " Plug the drive in to add them."
                }`}
          </Text>
          {busy ? (
            <Text accessibilityLiveRegion="polite" className="pt-stack text-foreground" style={{ fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] }}>
              Adding {progress.done + 1} of {progress.total}{progress.name ? `: ${progress.name}` : ""}
            </Text>
          ) : paths.length > 1 && usable ? (
            <View className="flex-row pt-stack">
              <Quiet label={`Add all ${paths.length} to this phone`} onPress={() => add(paths)} />
            </View>
          ) : undefined}
        </View>
      }
      ItemSeparatorComponent={() => <View style={{ height: hairline, marginLeft: space.margin, backgroundColor: c.border }} />}
      renderItem={({ item }) => {
        const name = baseName(item);
        const folder = item.includes("/") ? item.slice(0, item.lastIndexOf("/")) : "";
        const copy = newestCopy(item, drive.manifest[item]);
        return (
          <View className="flex-row items-center gap-stack pr-margin">
            <Pressable
              disabled={!canOpen}
              accessibilityRole={canOpen ? "button" : undefined}
              accessibilityLabel={name}
              onPress={() => open(item)}
              className="min-h-[56px] flex-1 justify-center gap-[2px] py-stack pl-margin active:bg-secondary"
            >
              <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>{name}</Text>
              <Text numberOfLines={1} className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
                {[folder, copy?.savedAt ? `Backed up ${when(copy.savedAt)}` : ""].filter(Boolean).join(" · ")}
              </Text>
            </Pressable>
            {usable && !busy ? <Quiet label="Add" onPress={() => add([item])} /> : null}
          </View>
        );
      }}
    />
  );
}
