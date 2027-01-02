import { useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Fragment, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { Working } from "@/components/Working";
import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { askWhere, deletedMessage } from "@/lib/ask";
import { previewCopy, previewLocal, restore, type Shown } from "@/lib/device";
import { when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { driveOnline, deleteFiles, photosAmong, sealedOf, setPlain, stepOn, trashDaysOf, useStore, type DriveLink } from "@/lib/store";
import { filePath, formatBytes, isSealedPath } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { hairline, radius, space, useThemeColors } from "@/lib/theme";

export default function FileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  // What is running and where on the page it was started: "phone", "delete" or a drive's id.
  const [busy, setBusy] = useState<{ at: string; label: string } | null>(null);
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
    setBusy({ at: drive.id, label: "Saving a readable copy. Keep the drive plugged in." });
    try {
      const result = await restore({ driveUri: drive.uri, path, sealed, name: file!.name });
      if (result === "done") toast.show({ message: "Copy saved", symbol: "checkmark.circle" });
    } catch {
      toast.show({ message: "That copy couldn't be opened. Check the drive and try again." });
    } finally {
      setBusy(null);
    }
  }

  function told(result: Shown) {
    if (result === "missing") toast.show({ message: "That copy isn't on this phone any more." });
    if (result === "unsupported") toast.show({ message: "This kind of file can't be shown here. Save a copy to open it in another app." });
  }

  async function open(drive: DriveLink, path: string, sealed: boolean) {
    if (busy) return;
    setBusy({ at: drive.id, label: "Getting it from the drive. Keep the drive plugged in." });
    try {
      told(await previewCopy({ driveUri: drive.uri, path, sealed, name: file!.name }));
    } catch {
      toast.show({ message: "That copy couldn't be opened. Check the drive and the recovery key." });
    } finally {
      setBusy(null);
    }
  }

  async function openLocal() {
    if (busy) return;
    setBusy({ at: "phone", label: "Opening it" });
    try {
      told(await previewLocal(file!));
    } catch {
      toast.show({ message: "That copy couldn't be opened." });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (busy) return;
    const { photos, unsaved } = photosAmong(s, [file!.id]);
    const where = await askWhere(1, photos, unsaved);
    if (!where) return;
    setBusy({ at: "delete", label: "Deleting" });
    const result = await deleteFiles([file!.id], where);
    setBusy(null);
    if (!result) {
      toast.show({ message: "Nothing was deleted." });
      return;
    }
    router.back();
    toast.show({ message: deletedMessage(1, where, photos), action: result.undo ? { label: "Undo", onPress: result.undo } : undefined });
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

      <View className="items-start pt-inset">
        <Quiet label="Open" onPress={openLocal} />
      </View>
      {busy?.at === "phone" ? <Working label={busy.label} className="mt-stack" /> : null}

      {s.encrypt ? (
        <View className="pt-inset">
          <Toggle
            label="Encrypt this file"
            detail={sealedOf(s, file) ? "Its copies on your drives can only be opened with your key." : "Its copies on your drives are readable by anyone who has the drive."}
            value={sealedOf(s, file)}
            onChange={(on) => setPlain([filePath(file)], !on)}
          />
        </View>
      ) : null}

      {s.drives.length === 0 ? (
        <Text className="pt-group text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
          Not on any drive yet. Add a drive to back this up.
        </Text>
      ) : null}

      {s.drives.map((drive) => {
        const entry = drive.manifest[filePath(file)];
        const step = stepOn(file, drive, s);
        const canRestore = drive.kind === "folder" && driveOnline(drive);
        const status = !entry ? "Not on this drive yet" : entry.missing ? "Only older copies are on this drive; the next backup writes the latest again" : entry.trashedAt ? "In this drive's trash; the next backup takes it back out" : step === "same" ? `Backed up ${when(entry.syncedAt)}` : "An earlier copy is here; the new one is waiting";
        return (
          <View key={drive.id} className="pt-group">
            <Text accessibilityRole="header" className="text-foreground" style={{ fontSize: 17, fontWeight: "600" }}>
              {drive.name}
            </Text>
            <Text style={{ fontSize: 15, lineHeight: 20, paddingTop: space.inline, color: step === "same" ? c.ok : c.waiting }}>{status}</Text>
            {entry?.sealed ? (
              <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>Encrypted</Text>
            ) : null}
            {entry && !entry.missing && canRestore ? (
              <View className="flex-row flex-wrap gap-stack pt-item">
                <Quiet label="Open this copy" onPress={() => open(drive, entry.path ?? filePath(file), !!entry.sealed)} />
                <Quiet label="Save a readable copy" onPress={() => bringBack(drive, entry.path ?? filePath(file), !!entry.sealed)} />
              </View>
            ) : null}
            {busy?.at === drive.id ? <Working label={busy.label} className="mt-stack" /> : null}
            {entry && entry.versions.length > 0 ? (
              <View className="pt-inset">
                <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18, paddingBottom: space.inline }}>
                  {entry.versions.length === 1 ? "1 older copy" : `${entry.versions.length} older copies`} kept, up to {s.keep}.{" "}
                  {canRestore ? "Tap one to open it." : drive.kind === "folder" ? "Plug the drive in to open them." : ""}
                </Text>
                {entry.versions.map((v, i) => (
                  <Fragment key={v.path}>
                    {i > 0 ? <View style={{ height: hairline, backgroundColor: c.border }} /> : null}
                    <View className="flex-row items-center">
                      <Pressable
                        disabled={!canRestore}
                        accessibilityRole={canRestore ? "button" : undefined}
                        accessibilityLabel={`Copy from ${when(v.savedAt)}${canRestore ? ", open" : ""}`}
                        onPress={() => open(drive, v.path, isSealedPath(v.path))}
                        className="min-h-[44px] flex-1 flex-row items-center justify-between gap-item active:opacity-60"
                      >
                        <Text className="flex-1 text-foreground" style={{ fontSize: 17 }}>{when(v.savedAt)}</Text>
                        <Text className="text-muted-foreground" style={{ fontSize: 15, fontVariant: ["tabular-nums"] }}>{v.size ? formatBytes(v.size) : ""}</Text>
                      </Pressable>
                      {canRestore ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Save a readable copy from ${when(v.savedAt)}`}
                          onPress={() => bringBack(drive, v.path, isSealedPath(v.path))}
                          className="min-h-[44px] min-w-[44px] items-end justify-center active:opacity-60"
                        >
                          <SymbolView {...symbolProps("arrow.down")} size={18} tintColor={c.accent} />
                        </Pressable>
                      ) : null}
                    </View>
                  </Fragment>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}

      <View className="items-start pt-pause">
        <Quiet destructive label="Delete" onPress={remove} />
        {busy?.at === "delete" ? <Working label={busy.label} className="mt-stack self-stretch" /> : null}
        <Text className="pt-stack text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
          {file.assetId
            ? `You choose where: from the app, from the photo library, or both. Deleted from the app, its copies on your drives move to the trash at the next backup and stay there for ${trashDaysOf(s)} days unless you delete them sooner.`
            : `The app's copy is deleted from this phone. Its copies on your drives move to the trash at the next backup and stay there for ${trashDaysOf(s)} days unless you delete them sooner.`}
        </Text>
      </View>
    </ScrollView>
  );
}
