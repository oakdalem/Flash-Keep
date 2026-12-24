import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Meter, Toggle } from "@/components/native";
import { GlassButton } from "@/components/ui/GlassButton";
import { chooseForRestore, FILE_TYPES, fileType, restoreFolders, type FileType } from "@/lib/browse";
import { libraryAvailable, restoreMany } from "@/lib/device";
import { plural } from "@/lib/format";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { driveOnline, useStore } from "@/lib/store";
import { newestCopy } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { hairline, space, useThemeColors } from "@/lib/theme";
import { gallery } from "@/lib/words";

const flip = <T,>(set: ReadonlySet<T>, item: T) => {
  const next = new Set(set);
  if (!next.delete(item)) next.add(item);
  return next;
};

/** Getting a whole backup back, on a new phone or after a loss: choose the kinds and folders, then one place to put them. */
export default function RestoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const drive = s.drives.find((d) => d.id === id);
  const [types, setTypes] = useState<ReadonlySet<FileType>>(new Set(FILE_TYPES.map((t) => t.type)));
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [toPhotos, setToPhotos] = useState(libraryAvailable);
  const [result, setResult] = useState<string | null>(null);

  const paths = useMemo(() => Object.keys(drive?.manifest ?? {}).filter((p) => !drive!.manifest[p].trashedAt && newestCopy(p, drive!.manifest[p])), [drive?.manifest]);
  const perType = useMemo(() => {
    const n: Record<FileType, number> = { photos: 0, videos: 0, documents: 0, other: 0 };
    for (const path of paths) n[fileType(path)]++;
    return n;
  }, [paths]);
  const folders = useMemo(() => restoreFolders(paths, types), [paths, types]);
  const chosen = useMemo(() => chooseForRestore(paths, types, skip), [paths, types, skip]);

  if (!drive) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-margin">
        <Text className="text-muted-foreground" style={{ fontSize: 17 }}>This drive was removed.</Text>
      </View>
    );
  }
  const blocked = drive.kind !== "folder" ? "This is a practice drive, so there is nothing to save from it." : !driveOnline(drive) ? "Plug the drive in to restore from it." : null;

  async function run() {
    if (progress || chosen.length === 0) return;
    setResult(null);
    const items = chosen.map((path) => {
      // A file whose latest copy is gone from the drive comes back as its newest older copy.
      const copy = newestCopy(path, drive!.manifest[path])!;
      const kind = fileType(path);
      return { path, diskPath: copy.path, sealed: copy.sealed, toPhotos: toPhotos && (kind === "photos" || kind === "videos") && /\.(jpe?g|png|heic|heif|gif|mov|mp4|m4v)$/i.test(path) };
    });
    setProgress({ done: 0, total: items.length, name: "" });
    try {
      const out = await restoreMany(drive!.uri, items, (done, name) => setProgress({ done, total: items.length, name }));
      if (out === "denied") setResult(`Allow access to all photos and videos in Settings, or turn off saving into ${gallery}.`);
      else if (out !== "canceled") {
        if (out.saved > 0) success();
        setResult(
          out.failed === 0
            ? `${plural(out.saved, "file")} saved.`
            : `${plural(out.saved, "file")} saved. ${out.failed} couldn't be opened: check the drive and the recovery key.`,
        );
      }
    } catch {
      setResult("The files couldn't be saved. Check the drive and try again.");
    } finally {
      setProgress(null);
    }
  }

  const barHeight = 50 + space.item;

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={folders}
        keyExtractor={(f) => f.folder || "/"}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ ...readable, flexGrow: 1, paddingBottom: insets.bottom + barHeight + space.pause + space.group }}
        ListHeaderComponent={
          <View className="px-margin pb-item pt-stack">
            <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
              Readable copies of the latest version of each file go into one place you choose, in the same folders as on {drive.name}.
            </Text>
            <View className="pt-inset">
              <Toggle
                label={`Photos and videos into ${gallery}`}
                detail={libraryAvailable ? `Everything else, and kinds ${gallery} can't take, goes into the place you choose.` : "Only on your phone."}
                value={toPhotos}
                onChange={setToPhotos}
                disabled={!libraryAvailable}
              />
            </View>
            <Text accessibilityRole="header" className="pt-group text-foreground" style={{ fontSize: 17, fontWeight: "600" }}>Kinds of file</Text>
            <View className="flex-row flex-wrap gap-stack pt-item">
              {FILE_TYPES.map((t) => {
                const on = types.has(t.type);
                return (
                  <Pressable
                    key={t.type}
                    accessibilityRole="checkbox"
                    aria-checked={on}
                    accessibilityLabel={`${t.label}, ${perType[t.type]}`}
                    onPress={() => setTypes((was) => flip(was, t.type))}
                    className={`min-h-[44px] flex-row items-center gap-stack rounded-control px-4 active:opacity-70 ${on ? "bg-primary" : "bg-secondary"}`}
                  >
                    <Text style={{ fontSize: 15, fontWeight: "600", color: on ? c.primaryForeground : c.foreground }}>{t.label}</Text>
                    <Text style={{ fontSize: 15, fontVariant: ["tabular-nums"], color: on ? c.primaryForeground : c.mutedForeground }}>{perType[t.type]}</Text>
                  </Pressable>
                );
              })}
            </View>
            {folders.length > 0 ? (
              <Text accessibilityRole="header" className="pt-group text-foreground" style={{ fontSize: 17, fontWeight: "600" }}>Folders</Text>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: hairline, marginLeft: space.margin, backgroundColor: c.border }} />}
        renderItem={({ item }) => {
          const on = !skip.has(item.folder);
          const name = item.folder || "Not in a folder";
          return (
            <Pressable
              accessibilityRole="checkbox"
              aria-checked={on}
              accessibilityLabel={`${name}, ${plural(item.count, "file")}`}
              onPress={() => setSkip((was) => flip(was, item.folder))}
              className="min-h-[52px] flex-row items-center gap-item px-margin active:bg-secondary"
            >
              <Text numberOfLines={1} ellipsizeMode="middle" className="flex-1" style={{ fontSize: 17, lineHeight: 22, color: on ? c.foreground : c.mutedForeground }}>
                {name}
              </Text>
              <Text className="text-muted-foreground" style={{ fontSize: 15, fontVariant: ["tabular-nums"] }}>{item.count}</Text>
              <View style={{ width: 22, opacity: on ? 1 : 0 }}>
                <SymbolView {...symbolProps("checkmark")} size={18} tintColor={c.accent} />
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <Text className="px-margin text-muted-foreground" style={{ fontSize: 17, lineHeight: 22 }}>
            {paths.length === 0 ? "Nothing has been backed up to this drive yet." : "Choose at least one kind of file."}
          </Text>
        }
      />
      <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
        <LinearGradient
          pointerEvents="none"
          colors={[`${c.background}00`, c.background, c.background]}
          locations={[0, 0.45, 1]}
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: -space.group }}
        />
        <View className="gap-stack" style={{ ...readable, paddingHorizontal: space.margin, paddingBottom: insets.bottom + space.item }}>
          {progress ? (
            <View className="gap-stack rounded-card bg-card p-inset" style={{ borderWidth: hairline, borderColor: c.border }}>
              <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 15 }}>
                {progress.name ? `Saving ${progress.name}` : "Choose where to put them"}
              </Text>
              <Meter bare kind="bar" label="Restore progress" value={progress.done} max={Math.max(1, progress.total)} valueText={`${progress.done} of ${progress.total} saved`} />
            </View>
          ) : (
            <>
              {result || blocked ? (
                <Text accessibilityLiveRegion="polite" className="text-foreground" style={{ fontSize: 15, lineHeight: 20 }}>{result ?? blocked}</Text>
              ) : null}
              {!blocked && chosen.length > 0 ? (
                <GlassButton prominent fullWidth tint={c.primary} systemImage="arrow.down.circle" label={`Restore ${plural(chosen.length, "file")}`} onPress={run} />
              ) : null}
            </>
          )}
        </View>
      </View>
    </View>
  );
}
