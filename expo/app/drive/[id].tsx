import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { useToast } from "@/components/ui/Toast";
import { previewCopy, restore } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { askRebuild, settleDriveSettings } from "@/lib/ask";
import { driveId, driveOnline, driveOnly, rebuildLeftOut, recheckDrive, renameDrive, useStore } from "@/lib/store";
import { baseName, isSealedPath } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { useDriveWatch } from "@/lib/drive-watch";
import { hairline, space, useThemeColors } from "@/lib/theme";
import { Input } from "@/components/ui/Input";

/** One line of the list: a file's latest copy, or one of its older copies set beneath it. */
type Row = { key: string; path: string; diskPath: string; sealed: boolean; older?: number; gone?: boolean };

/** Everything one drive holds, whether or not it is still in the app: where a lost phone's files are got back. */
export default function DriveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStore();
  useDriveWatch();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // Android has no system box to type a name into, so the name is typed on the page.
  const [naming, setNaming] = useState<string | null>(null);
  const drive = s.drives.find((d) => d.id === id);
  const { rows, count, inTrash } = useMemo(() => {
    const all = Object.entries(drive?.manifest ?? {});
    // Deleted files are listed in the drive's trash instead.
    const entries = all.filter(([, e]) => !e.trashedAt).sort((a, b) => a[0].localeCompare(b[0]));
    const rows: Row[] = [];
    for (const [path, entry] of entries) {
      rows.push({ key: path, path, diskPath: entry.path ?? path, sealed: !!entry.sealed, gone: !!entry.missing });
      for (const v of entry.versions) rows.push({ key: v.path, path, diskPath: v.path, sealed: isSealedPath(v.path), older: v.savedAt });
    }
    return { rows, count: entries.length, inTrash: all.length - entries.length };
  }, [drive?.manifest]);

  if (!drive) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-margin">
        <Text className="text-muted-foreground" style={{ fontSize: 17 }}>This drive was removed.</Text>
      </View>
    );
  }
  const canRestore = drive.kind === "folder" && driveOnline(drive);

  // The name is only what the app calls the drive; the folder on the drive keeps its own.
  function rename() {
    if (Platform.OS === "android") {
      setNaming(drive!.name);
      return;
    }
    if (Platform.OS === "web") {
      const next = (globalThis as { prompt?: (text: string, value?: string) => string | null }).prompt?.("Name this drive", drive!.name);
      if (next) renameDrive(drive!.id, next);
      return;
    }
    Alert.prompt("Name this drive", "Only the app uses this name. Nothing on the drive changes.", (next) => renameDrive(drive!.id, next), "plain-text", drive!.name);
  }

  function saveName() {
    if (naming?.trim()) renameDrive(drive!.id, naming.trim());
    setNaming(null);
  }

  async function check() {
    if (busy) return;
    setBusy(true);
    let gone = await recheckDrive(drive!.id);
    let rebuilt = false;
    // An empty list is made again only when the person says so.
    if (typeof gone !== "number" && gone.failed === "damaged" && (await askRebuild(drive!.name))) {
      gone = await recheckDrive(drive!.id, true);
      rebuilt = typeof gone === "number";
    }
    // Rechecking also settles any setting this drive holds differently, the same way choosing it or backing up does.
    const settled = typeof gone === "number" ? await settleDriveSettings(drive!.id) : "ok";
    setBusy(false);
    // Copies a rebuild could not read are left out of the list, and said.
    const left = rebuilt ? rebuildLeftOut() : 0;
    const files =
      typeof gone !== "number"
        ? gone.failed === "busy"
          ? "A backup is running. Recheck once it has finished."
          : gone.failed === "unplugged"
            ? `Flash Keep can't see ${drive!.name} right now. Unplug it, plug it back in and recheck.`
            : gone.failed === "damaged"
              ? `${drive!.name}'s list of files is damaged, so nothing on it was changed. Your backed-up files are still there. Recheck the drive to rebuild the list.`
              : gone.failed === "key" && gone.files
              ? `This phone's key opens none of the encrypted files on ${drive!.name} (${plural(gone.files, "file")} tried), so its list was not rebuilt and nothing on the drive was changed. That happens when the drive was backed up with a different key, for example before the app was installed again. On the Drives screen, open Recovery key, choose Enter a key from another phone and enter the key the drive was backed up with, then recheck.`
              : gone.failed === "key"
              ? `${drive!.name} is plugged in, but this phone's key doesn't open its list of files. That happens when the drive was backed up with a different key, for example by this phone before a key from another phone was entered. On the Drives screen, open Recovery key, choose Enter a key from another phone and enter the key the drive was backed up with, then recheck.`
              : gone.failed === "write"
                ? `${drive!.name} was read, but its list couldn't be updated on it. Check that the drive isn't full or locked against writing, then recheck.${gone.detail ? ` (${gone.detail})` : ""}`
                : `${drive!.name} is plugged in, but its list of files couldn't be read. Unplug it, plug it back in and recheck.${gone.detail ? ` (${gone.detail})` : ""}`
        : rebuilt
          ? `${drive!.name}'s list of files was rebuilt from the files on the drive.${left > 0 ? ` ${plural(left, "file")} on the drive ${left === 1 ? "is" : "are"} empty or cut short and ${left === 1 ? "was" : "were"} left out. The next backup writes ${left === 1 ? "it" : "them"} again from this phone.` : ""}`
          : gone === 0
          ? "Everything is still on the drive. Nothing needs writing again."
          : `${plural(gone, "file")} missing from the drive. The next backup writes ${gone === 1 ? "it" : "them"} again.`;
    toast.show({ message: settled === "failed" ? `${files} The settings couldn't be saved on the drive.` : files });
  }

  async function act(row: Row, what: "open" | "save") {
    if (busy) return;
    setBusy(true);
    const copy = { driveUri: drive!.uri, path: row.diskPath, sealed: row.sealed, name: baseName(row.path) };
    try {
      if (what === "save") {
        if ((await restore(copy)) === "done") toast.show({ message: "Copy saved", symbol: "checkmark.circle" });
      } else {
        toast.show({ message: "Getting it from the drive…" });
        if ((await previewCopy(copy)) !== "shown") {
          toast.show({ message: "This kind of file can't be shown here. Save a copy to open it in another app." });
        }
      }
    } catch {
      toast.show({ message: "That copy couldn't be opened. Check the drive and the recovery key." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView className="bg-background" style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
    <FlatList
      className="flex-1 bg-background"
      keyboardShouldPersistTaps="handled"
      data={rows}
      keyExtractor={(r) => r.key}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ ...readable, flexGrow: 1, paddingBottom: insets.bottom + space.group }}
      ListHeaderComponent={
        <View className="gap-inline px-margin pb-item pt-stack">
          <Text accessibilityRole="header" className="text-foreground" style={{ fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3 }}>
            {drive.name}
          </Text>
          {drive.mark ? (
            <Text selectable className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>{driveId(drive)}</Text>
          ) : null}
          {drive.folder && drive.folder !== drive.name ? (
            <Text selectable className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>Folder on the drive: {drive.folder}</Text>
          ) : null}
          <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
            {count === 0
              ? "Nothing has been backed up to this drive yet."
              : `${plural(count, "file")}${drive.lastSyncAt ? `, last backup ${when(drive.lastSyncAt)}` : ""}. ${
                  canRestore ? "Tap one to open it, or the arrow to save a readable copy. Older copies sit under their file." : drive.kind === "folder" ? "Plug the drive in to open what is on it." : ""
                }`}
          </Text>
          {(
            <View className="flex-row flex-wrap gap-stack pt-stack">
              {count > 0 ? <Quiet label="Restore many at once" onPress={() => router.push(`/restore/${drive.id}`)} /> : null}
              {count > 0 && canRestore && !s.reading ? <Quiet label="Recheck the drive" onPress={check} /> : null}
              {naming === null ? <Quiet label="Rename" onPress={rename} /> : null}
              {driveOnly(s, drive).length > 0 ? <Quiet label={`Not on this phone (${driveOnly(s, drive).length})`} onPress={() => router.push(`/incoming/${drive.id}`)} /> : null}
              <Quiet label={inTrash > 0 ? `Trash (${inTrash})` : "Trash"} onPress={() => router.push(`/trash/${drive.id}`)} />
            </View>
          )}
          {s.reading ? (
            <View accessibilityRole="progressbar" accessibilityLabel={`Checking ${s.reading}`} className="min-h-[44px] flex-row items-center gap-stack pt-stack">
              <ActivityIndicator color={c.primary} />
              <Text className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20 }}>Checking {s.reading}. This can take a moment on a full drive.</Text>
            </View>
          ) : null}
          {naming !== null ? (
            <View className="gap-stack pt-stack">
              <Input
                autoFocus
                value={naming}
                onChangeText={setNaming}
                accessibilityLabel="Name this drive"
                placeholder="Name this drive"
                returnKeyType="done"
                onSubmitEditing={saveName}
              />
              <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>Only the app uses this name. Nothing on the drive changes.</Text>
              <View className="flex-row gap-stack">
                <Quiet label="Save name" onPress={saveName} />
                <Quiet label="Cancel" onPress={() => setNaming(null)} />
              </View>
            </View>
          ) : null}
        </View>
      }
      ItemSeparatorComponent={() => <View style={{ height: hairline, marginLeft: space.margin, backgroundColor: c.border }} />}
      renderItem={({ item }) => {
        const folder = item.path.includes("/") ? item.path.slice(0, item.path.lastIndexOf("/")) : "";
        const name = baseName(item.path);
        return (
          <View className="flex-row items-center pr-stack">
            <Pressable
              disabled={!canRestore || item.gone}
              accessibilityRole={canRestore && !item.gone ? "button" : undefined}
              accessibilityLabel={item.older ? `${name}, older copy from ${when(item.older)}` : item.gone ? `${name}, only older copies are on this drive` : name}
              onPress={() => act(item, "open")}
              className="min-h-[52px] flex-1 justify-center gap-[2px] py-stack pl-margin active:bg-secondary"
              style={item.older ? { paddingLeft: space.margin + space.inset } : undefined}
            >
              {item.older ? (
                <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>Older copy, {when(item.older)}</Text>
              ) : (
                <>
                  <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>{name}</Text>
                  {folder || item.gone ? (
                    <Text numberOfLines={1} className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
                      {[folder, item.gone ? "Only older copies are on this drive" : ""].filter(Boolean).join(" · ")}
                    </Text>
                  ) : null}
                </>
              )}
            </Pressable>
            {canRestore && !item.gone ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Save a readable copy of ${name}`}
                onPress={() => act(item, "save")}
                className="min-h-[44px] min-w-[44px] items-center justify-center active:opacity-60"
              >
                <SymbolView {...symbolProps("arrow.down")} size={18} tintColor={c.accent} />
              </Pressable>
            ) : null}
          </View>
        );
      }}
    />
    </KeyboardAvoidingView>
  );
}
