import { useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { Working } from "@/components/Working";
import { Meter } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { previewCopy } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { addFromDrive, driveOnline, driveOnly, trashFromDrive, useStore } from "@/lib/store";
import { baseName, newestCopy } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { hairline, space, useThemeColors } from "@/lib/theme";
import { gallery } from "@/lib/words";

const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

type Row = { key: string; folder: string; paths: string[] } | { key: string; path: string };

/** Files a drive holds that this phone does not, such as ones backed up from another phone, and the way to add them here. */
export default function IncomingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  // Choosing some of the files, to add them or to send them to the trash. Null when not choosing.
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  // The name of the copy being fetched from the drive to look at. Null when none is.
  const [opening, setOpening] = useState<string | null>(null);
  const drive = s.drives.find((d) => d.id === id);
  const paths = useMemo(() => (drive ? driveOnly(s, drive) : []), [drive, s.files, s.deleted]);
  // Each folder's files under its name, so a whole folder can be chosen at once.
  const rows = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const p of paths) groups.set(folderOf(p), [...(groups.get(folderOf(p)) ?? []), p]);
    const out: Row[] = [];
    for (const folder of [...groups.keys()].sort((a, b) => a.localeCompare(b))) {
      const inside = groups.get(folder)!;
      // A folder's row stands for everything beneath it, folders inside it included.
      if (folder) out.push({ key: `folder:${folder}`, folder, paths: paths.filter((p) => p.startsWith(`${folder}/`)) });
      for (const path of inside) out.push({ key: path, path });
    }
    return out;
  }, [paths]);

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
  // Only what is still listed counts: a file added or sent to the trash meanwhile drops out.
  const chosen = picked ? paths.filter((p) => picked.has(p)) : [];

  function toggle(which: readonly string[]) {
    const next = new Set(picked ?? []);
    const all = which.every((p) => next.has(p));
    for (const p of which) if (all) next.delete(p);
    else next.add(p);
    setPicked(next);
  }

  async function add(which: string[]) {
    if (busy || opening || which.length === 0) return;
    setPicked(null);
    setProgress({ done: 0, total: which.length, name: "" });
    const result = await addFromDrive(drive!.id, which, (done, name) => setProgress({ done, total: which.length, name }));
    setProgress(null);
    if (result === "canceled") return;
    toast.show({
      message: !result
        ? "The drive couldn't be read. Check that it is plugged in."
        : result === "wrong"
          ? "Files can't be put in that place. Choose a folder in the phone's storage or on a card."
          : result.failed === 0
            ? `${plural(result.added, "file")} added to this phone.`
            : result.waiting === result.failed
              ? `${plural(result.added, "file")} added. ${plural(result.failed, "file")} couldn't be: choose ${result.failed === 1 ? "its" : "their"} folder again on the first screen, then add ${result.failed === 1 ? "it" : "them"} here.`
              : `${plural(result.added, "file")} added. ${plural(result.failed, "file")} couldn't be: check the drive, that this phone has the same recovery key, and that no other file with the same name is already in the folder.`,
      symbol: typeof result === "object" && result && result.failed === 0 ? "checkmark.circle" : undefined,
    });
  }

  // Nothing is touched on the drive now: like a file deleted in the app, its copy goes to the trash at the next backup.
  function trash(which: string[]) {
    if (busy || which.length === 0) return;
    const undo = trashFromDrive(which);
    setPicked(null);
    toast.show({
      message: `${plural(which.length, "file")} will go to the trash on your drives at the next backup. ${which.length === 1 ? "It stays" : "They stay"} there until the trash is emptied.`,
      action: { label: "Undo", onPress: undo },
    });
  }

  async function open(path: string) {
    if (busy || opening) return;
    const copy = newestCopy(path, drive!.manifest[path]);
    if (!copy) return;
    setOpening(baseName(path));
    try {
      const shown = await previewCopy({ driveUri: drive!.uri, path: copy.path, sealed: copy.sealed, name: baseName(path) });
      if (shown !== "shown") toast.show({ message: "This kind of file can't be shown here. Add it to this phone to open it." });
    } catch {
      toast.show({ message: "That copy couldn't be opened. Check the drive and the recovery key." });
    } finally {
      setOpening(null);
    }
  }

  const mark = (on: boolean, some = false) => (
    <SymbolView {...symbolProps(on ? "checkmark.circle" : some ? "minus.circle" : "circle")} size={24} tintColor={on || some ? c.accent : c.mutedForeground} />
  );

  return (
    <FlatList
      className="flex-1 bg-background"
      data={rows}
      keyExtractor={(r) => r.key}
      extraData={picked}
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
              : `${plural(paths.length, "file")} on this drive ${paths.length === 1 ? "isn't" : "aren't"} on this phone: backed up from another phone, or taken off this one. Adding puts photos and videos from the photo library into ${gallery}, and other files back into their folder or into a folder you choose. The app keeps no copy of its own. Nothing on the drive is rewritten. Files you don't want any more can be chosen and moved to the trash instead.${
                  usable ? "" : " Plug the drive in to add them."
                }`}
          </Text>
          {busy ? (
            <Working label={`Adding ${Math.min(progress.done + 1, progress.total)} of ${progress.total}${progress.name ? `: ${progress.name}` : ""}. Keep the drive plugged in.`} className="mt-stack">
              <Meter bare kind="bar" label="Adding progress" value={progress.done} max={Math.max(1, progress.total)} valueText={`${progress.done} of ${progress.total} added`} />
            </Working>
          ) : opening ? (
            <Working label={`Getting ${opening} from the drive. Keep the drive plugged in.`} className="mt-stack" />
          ) : picked ? (
            <View className="gap-stack pt-stack">
              <Text accessibilityLiveRegion="polite" className="text-foreground" style={{ fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] }}>
                {chosen.length === 0 ? "Tap files or folders to choose them." : `${plural(chosen.length, "file")} chosen`}
              </Text>
              <View className="flex-row flex-wrap gap-stack">
                {chosen.length > 0 ? <Quiet destructive label="Move to trash" onPress={() => trash(chosen)} /> : null}
                {chosen.length > 0 && usable ? <Quiet label="Add to this phone" onPress={() => add(chosen)} /> : null}
                <Quiet label={chosen.length === paths.length ? "Choose none" : "Choose all"} onPress={() => setPicked(chosen.length === paths.length ? new Set() : new Set(paths))} />
                <Quiet label="Done" onPress={() => setPicked(null)} />
              </View>
            </View>
          ) : paths.length > 0 ? (
            <View className="flex-row flex-wrap gap-stack pt-stack">
              {paths.length > 1 && usable ? <Quiet label={`Add all ${paths.length} to this phone`} onPress={() => add(paths)} /> : null}
              <Quiet label="Choose files" onPress={() => setPicked(new Set())} />
            </View>
          ) : undefined}
        </View>
      }
      ItemSeparatorComponent={() => <View style={{ height: hairline, marginLeft: space.margin, backgroundColor: c.border }} />}
      renderItem={({ item }) => {
        if ("folder" in item) {
          const n = item.paths.filter((p) => picked?.has(p)).length;
          const all = n === item.paths.length;
          return (
            <Pressable
              disabled={!picked}
              accessibilityRole={picked ? "checkbox" : "header"}
              accessibilityState={picked ? { checked: all ? true : n > 0 ? "mixed" : false } : undefined}
              accessibilityLabel={`Folder ${item.folder}, ${plural(item.paths.length, "file")}`}
              onPress={() => toggle(item.paths)}
              className="min-h-[44px] flex-row items-center gap-stack bg-secondary px-margin py-inline active:opacity-70"
            >
              {picked ? mark(all, n > 0) : <SymbolView {...symbolProps("folder")} size={18} tintColor={c.mutedForeground} />}
              <Text numberOfLines={1} ellipsizeMode="middle" className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20, fontWeight: "600" }}>{item.folder}</Text>
              <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] }}>{plural(item.paths.length, "file")}</Text>
            </Pressable>
          );
        }
        const path = item.path;
        const name = baseName(path);
        const copy = newestCopy(path, drive.manifest[path]);
        const on = !!picked?.has(path);
        return (
          <View className="flex-row items-center gap-stack pr-margin">
            <Pressable
              disabled={!picked && !canOpen}
              accessibilityRole={picked ? "checkbox" : canOpen ? "button" : undefined}
              accessibilityState={picked ? { checked: on } : undefined}
              accessibilityLabel={name}
              onPress={() => (picked ? toggle([path]) : open(path))}
              className="min-h-[56px] flex-1 flex-row items-center gap-stack py-stack pl-margin active:bg-secondary"
            >
              {picked ? mark(on) : null}
              <View className="flex-1 justify-center gap-[2px]">
                <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>{name}</Text>
                {copy?.savedAt ? (
                  <Text numberOfLines={1} className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>Backed up {when(copy.savedAt)}</Text>
                ) : null}
              </View>
            </Pressable>
            {usable && !busy && !opening && !picked ? <Quiet label="Add" onPress={() => add([path])} /> : null}
          </View>
        );
      }}
    />
  );
}
