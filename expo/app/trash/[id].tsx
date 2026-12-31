import { useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { useToast } from "@/components/ui/Toast";
import { previewCopy } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { deletedElsewhere, driveOnline, driveTrouble, emptyTrash, putBackFromTrash, trashDaysOf, useStore } from "@/lib/store";
import { baseName, newestCopy, canPurge, purgeableAt, type Entry } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { hairline, space, useThemeColors } from "@/lib/theme";

type Item = { path: string; entry: Entry };
type Row = Item | { folder: string; items: Item[] };

const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

// Deleting for good cannot be undone, so it is asked about first.
function confirm(title: string, message: string, action: string, onYes: () => void) {
  if (Platform.OS === "web") {
    if ((globalThis as { confirm?: (text: string) => boolean }).confirm?.(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: action, style: "destructive", onPress: onYes },
  ]);
}

/** A drive's trash: files deleted on a phone, kept on the drive with their older copies until deleted for good, listed under their folders. */
export default function TrashScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  // What the drive is being asked to do right now, shown beside a spinner.
  const [busy, setBusy] = useState<string | null>(null);
  const drive = s.drives.find((d) => d.id === id);
  const items = useMemo<Item[]>(
    () =>
      Object.entries(drive?.manifest ?? {})
        .filter(([, entry]) => entry.trashedAt)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([path, entry]) => ({ path, entry })),
    [drive?.manifest],
  );
  // Folders start shut and only the ones opened by hand are open. Each folder's files sit under its name; a shut folder hides the folders inside it too.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const rows = useMemo<Row[]>(() => {
    const groups = new Map<string, Item[]>();
    for (const i of items) groups.set(folderOf(i.path), [...(groups.get(folderOf(i.path)) ?? []), i]);
    const out: Row[] = [];
    for (const folder of [...groups.keys()].sort((a, b) => a.localeCompare(b))) {
      if ([...groups.keys()].some((o) => o && !opened.has(o) && folder.startsWith(`${o}/`))) continue;
      // A folder's row stands for everything beneath it, folders inside it included.
      if (folder) out.push({ folder, items: items.filter((i) => i.path.startsWith(`${folder}/`)) });
      // Files in no folder have no row to open, so they always show.
      if (!folder || opened.has(folder)) out.push(...groups.get(folder)!);
    }
    return out;
  }, [items, opened]);

  if (!drive) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-margin">
        <Text className="text-muted-foreground" style={{ fontSize: 17 }}>This drive was removed.</Text>
      </View>
    );
  }
  const now = Date.now();
  const usable = driveOnline(drive);
  const canOpen = drive.kind === "folder" && usable;
  const trashDays = trashDaysOf(s);
  const ready = items.filter((i) => canPurge(i.entry, now, trashDays));
  // A file this phone still holds, deleted from another phone, waits for a choice: emptying the trash leaves it.
  const waiting = new Set(deletedElsewhere(s, drive));
  const all = items.filter((i) => !waiting.has(i.path));

  async function open(item: Item) {
    if (busy) return;
    setBusy("Getting it from the drive");
    toast.show({ message: "Getting it from the drive…" });
    try {
      const copy = newestCopy(item.path, item.entry);
      if (!copy) throw new Error("no copy");
      const shown = await previewCopy({ driveUri: drive!.uri, path: copy.path, sealed: copy.sealed, name: baseName(item.path) });
      if (shown !== "shown") toast.show({ message: "This kind of file can't be shown here. Put it back, then save a copy from the drive's list." });
    } catch {
      toast.show({ message: "That copy couldn't be opened. Check the drive and the recovery key." });
    } finally {
      setBusy(null);
    }
  }

  async function back(which: Item[], folder?: string) {
    if (busy || which.length === 0) return;
    setBusy(`Putting ${plural(which.length, "file")} back`);
    const where = await putBackFromTrash(drive!.id, which.map((i) => i.path));
    setBusy(null);
    if (where === "canceled") return;
    const item = which[0];
    if (folder && (where === "phone" || where === "drive")) {
      toast.show({
        message:
          where === "phone"
            ? `${plural(which.length, "file")} from ${folder} ${which.length === 1 ? "is" : "are"} out of the trash and back on this phone.`
            : drive!.kind !== "folder"
              ? `${plural(which.length, "file")} from ${folder} ${which.length === 1 ? "is" : "are"} back in the drive's list.`
              : `${plural(which.length, "file")} from ${folder} ${which.length === 1 ? "is" : "are"} out of the trash, but not all could be brought back onto this phone. Save a copy from the drive's list.`,
      });
      return;
    }
    toast.show({
      message:
        where === "wrong"
          ? "Files can't be put in that place. Choose a folder in the phone's storage or on a card."
          : where === "phone"
          ? `${baseName(item.path)} is out of the trash and back on this phone.`
          : where === "drive" && drive!.kind !== "folder"
            ? `${baseName(item.path)} is back in the drive's list.`
            : where === "drive"
            ? `${baseName(item.path)} is out of the trash, but couldn't be brought back onto this phone. Save a copy from the drive's list.`
            : driveTrouble("The drive couldn't be read. Check that it is plugged in.")!,
    });
  }

  function purge(paths: string[]) {
    if (busy || paths.length === 0) return;
    const one = paths.length === 1;
    const early = paths.filter((p) => !canPurge(drive!.manifest[p] ?? {}, now, trashDays)).length;
    confirm(
      early > 0 ? `Delete ${plural(paths.length, "file")} for good before ${one ? "its" : "their"} ${trashDays} days are up?` : `Delete ${plural(paths.length, "file")} for good?`,
      `${one ? "It is" : "They are"} erased from ${drive!.name} with ${one ? "its" : "their"} older copies.${
        early > 0 ? ` ${early === paths.length ? (one ? "It has" : "They have") : `${early} of them ${early === 1 ? "has" : "have"}`} not been in the trash for ${trashDays} days yet. Anything that is not on this phone or on another drive is gone.` : ""
      } This can't be undone.`,
      "Delete for good",
      async () => {
        const doing = `Deleting ${plural(paths.length, "file")} for good`;
        setBusy(doing);
        const result = await emptyTrash(drive!.id, paths, early > 0, (removed) => {
          if (!one) setBusy(`${doing}: ${removed} done`);
        });
        setBusy(null);
        toast.show({
          message: !result
            ? driveTrouble("The drive couldn't be read. Check that it is plugged in.")!
            : `${plural(result.removed, "file")} deleted for good.${result.refused ? ` ${plural(result.refused, "file")} left: not ${trashDays} days in the trash yet.` : ""}`,
        });
      },
    );
  }

  return (
    <FlatList
      className="flex-1 bg-background"
      data={rows}
      keyExtractor={(r) => ("folder" in r ? `folder:${r.folder}` : r.path)}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ ...readable, flexGrow: 1, paddingBottom: insets.bottom + space.group }}
      ListHeaderComponent={
        <View className="gap-inline px-margin pb-item pt-stack">
          <Text accessibilityRole="header" className="text-foreground" style={{ fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3 }}>
            {drive.name}
          </Text>
          <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
            {items.length === 0
              ? "The trash on this drive is empty. A file you delete in the app lands here at the next backup to this drive, with its older copies."
              : `Files you deleted stay on this drive with their older copies. ${
                  s.trashAuto
                    ? `Each is deleted for good at the first backup ${trashDays} days after the drive recorded it.`
                    : `Each is kept for ${trashDays} days from the date the drive recorded it, and deleted for good only by you.`
                } You can change this on the Drives screen, and delete any of them sooner here.${
                  usable ? "" : " Plug the drive in to put files back or delete them."
                }`}
          </Text>
          {busy ? (
            <View accessibilityRole="progressbar" accessibilityLabel={busy} className="mt-stack min-h-[44px] flex-row items-center gap-stack rounded-card bg-card p-inset" style={{ borderWidth: hairline, borderColor: c.border }}>
              <ActivityIndicator color={c.primary} />
              <Text className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] }}>{busy}. Keep the drive plugged in.</Text>
            </View>
          ) : usable && (ready.length > 0 || all.length > 0) ? (
            <View className="flex-row flex-wrap gap-stack pt-stack">
              {ready.length > 0 && ready.length < items.length ? (
                <Quiet destructive label={`Delete ${plural(ready.length, "file")} past ${trashDays} days`} onPress={() => purge(ready.map((i) => i.path))} />
              ) : null}
              {all.length > 0 ? <Quiet destructive label={`Empty the trash now (${plural(all.length, "file")})`} onPress={() => purge(all.map((i) => i.path))} /> : null}
            </View>
          ) : null}
          {usable && all.length < items.length ? (
            <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
              {plural(items.length - all.length, "file")} still on this phone {items.length - all.length === 1 ? "waits" : "wait"} for your choice under Deleted elsewhere, so emptying the trash leaves {items.length - all.length === 1 ? "it" : "them"}.
            </Text>
          ) : null}
        </View>
      }
      ItemSeparatorComponent={() => <View style={{ height: hairline, marginLeft: space.margin, backgroundColor: c.border }} />}
      renderItem={({ item }) => {
        if ("folder" in item) {
          const open = opened.has(item.folder);
          const mine = item.items.filter((i) => !waiting.has(i.path));
          return (
            <View className="flex-row items-center gap-stack bg-secondary pr-margin">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={`Folder ${item.folder}, ${plural(item.items.length, "file")}`}
                onPress={() => {
                  const next = new Set(opened);
                  if (open) next.delete(item.folder);
                  else next.add(item.folder);
                  setOpened(next);
                }}
                className="min-h-[44px] flex-1 flex-row items-center gap-stack py-inline pl-margin active:opacity-70"
              >
                <SymbolView {...symbolProps(open ? "chevron.down" : "chevron.right")} size={16} tintColor={c.mutedForeground} />
                <SymbolView {...symbolProps("folder")} size={18} tintColor={c.mutedForeground} />
                <Text numberOfLines={1} ellipsizeMode="middle" className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20, fontWeight: "600" }}>{item.folder}</Text>
                <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] }}>{plural(item.items.length, "file")}</Text>
              </Pressable>
              {usable ? <Quiet label="Put back" onPress={() => back(item.items, item.folder)} /> : null}
              {usable && mine.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete everything in ${item.folder} for good`}
                  onPress={() => purge(mine.map((i) => i.path))}
                  className="min-h-[44px] min-w-[44px] items-center justify-center active:opacity-60"
                >
                  <SymbolView {...symbolProps("trash")} size={20} tintColor={c.mutedForeground} />
                </Pressable>
              ) : null}
            </View>
          );
        }
        const name = baseName(item.path);
        const due = canPurge(item.entry, now, trashDays);
        const days = Math.ceil((purgeableAt(item.entry, trashDays) - now) / 86400000);
        const older = item.entry.versions.length;
        return (
          <View className="flex-row items-center gap-stack pr-margin">
            <Pressable
              disabled={!canOpen}
              accessibilityRole={canOpen ? "button" : undefined}
              accessibilityLabel={`${name}, in the trash since ${when(item.entry.trashedAt!)}`}
              onPress={() => open(item)}
              className="min-h-[64px] flex-1 justify-center gap-[2px] py-stack pl-margin active:bg-secondary"
            >
              <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>{name}</Text>
              <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
                In the trash since {when(item.entry.trashedAt!)}{older ? `, with ${older === 1 ? "1 older copy" : `${older} older copies`}` : ""}
              </Text>
              <Text style={{ fontSize: 13, lineHeight: 18, color: due ? c.destructive : c.mutedForeground }}>
                {s.trashAuto
                  ? due ? "Deleted for good at the next backup" : `Deleted for good in ${plural(days, "day")}`
                  : due ? `Past its ${trashDays} days` : `${plural(days, "day")} left`}
              </Text>
            </Pressable>
            {usable ? <Quiet label="Put back" onPress={() => back([item])} /> : null}
            {usable ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Delete ${name} for good`}
                onPress={() => purge([item.path])}
                className="min-h-[44px] min-w-[44px] items-center justify-center active:opacity-60"
              >
                <SymbolView {...symbolProps("trash")} size={20} tintColor={due ? c.destructive : c.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        );
      }}
    />
  );
}
