import { useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { useToast } from "@/components/ui/Toast";
import { askPhotosToo } from "@/lib/ask";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { deleteFiles, deletedElsewhere, driveOnline, putBackFromTrash, useStore } from "@/lib/store";
import { baseName, filePath } from "@/lib/sync";
import { hairline, space, useThemeColors } from "@/lib/theme";
import { gallery } from "@/lib/words";

/** Files this phone still holds that another phone deleted. They wait in the drive's trash until the person chooses, file by file or all at once. */
export default function DeletedElsewhereScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const drive = s.drives.find((d) => d.id === id);
  const paths = useMemo(() => (drive ? deletedElsewhere(s, drive) : []), [drive, s.files, s.kept]);

  if (!drive) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-margin">
        <Text className="text-muted-foreground" style={{ fontSize: 17 }}>This drive was removed.</Text>
      </View>
    );
  }
  const usable = driveOnline(drive);

  async function keep(which: string[]) {
    if (busy) return;
    setBusy(true);
    const done = await putBackFromTrash(drive!.id, which);
    setBusy(false);
    if (done === "canceled") return;
    toast.show({
      message: done === "wrong" ? "Files can't be put in that place. Choose a folder in the phone's storage or on a card." : done ? `${plural(which.length, "file")} kept and taken out of the trash on ${drive!.name}.` : "The drive couldn't be read. Check that it is plugged in.",
    });
  }

  async function remove(which: string[]) {
    if (busy) return;
    const gone = new Set(which);
    const files = s.files.filter((f) => gone.has(filePath(f)));
    const photos = files.filter((f) => !!f.assetId).length;
    // The app lets go of them and the drive's copy stays in its trash; for photos the person says whether Photos keeps them.
    const library = await askPhotosToo(files.length, photos);
    if (library === null) return;
    setBusy(true);
    const result = await deleteFiles(files.map((f) => f.id), { app: true, library });
    setBusy(false);
    if (!result) return;
    toast.show({
      message: `${plural(result.count, "file")} removed from the app${library ? ` and from ${gallery}` : ""}. ${result.count === 1 ? "It stays" : "They stay"} in the trash on the drive.`,
      action: result.undo ? { label: "Undo", onPress: result.undo } : undefined,
    });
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
              ? "Nothing to choose. When another phone deletes a file this phone still has, it is listed here."
              : `${plural(paths.length, "file")} on this phone ${paths.length === 1 ? "was" : "were"} deleted from another phone and ${paths.length === 1 ? "sits" : "sit"} in this drive's trash. Backups leave ${paths.length === 1 ? "it" : "them"} alone until you choose. Remove takes the file out of the app; for a photo, you choose whether Photos keeps it.${
                  usable ? "" : " Plug the drive in to keep files."
                }`}
          </Text>
          {paths.length > 1 && !busy ? (
            <View className="flex-row flex-wrap gap-stack pt-stack">
              {usable ? <Quiet label={`Keep all ${paths.length}`} onPress={() => keep(paths)} /> : null}
              <Quiet destructive label={`Remove all ${paths.length} here too`} onPress={() => remove(paths)} />
            </View>
          ) : undefined}
        </View>
      }
      ItemSeparatorComponent={() => <View style={{ height: hairline, marginLeft: space.margin, backgroundColor: c.border }} />}
      renderItem={({ item }) => {
        const name = baseName(item);
        const at = drive.manifest[item]?.trashedAt;
        return (
          <View className="gap-stack px-margin py-stack">
            <View className="gap-[2px]">
              <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>{name}</Text>
              <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>{at ? `Deleted ${when(at)}` : "Deleted"}</Text>
            </View>
            {busy ? undefined : (
              <View className="flex-row gap-stack">
                {usable ? <Quiet label="Keep" onPress={() => keep([item])} /> : null}
                <Quiet destructive label="Remove here too" onPress={() => remove([item])} />
              </View>
            )}
          </View>
        );
      }}
    />
  );
}
