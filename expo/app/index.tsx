import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Enclosure, type Bay } from "@/components/Enclosure";
import { Quiet } from "@/components/Quiet";
import { EmptyState, HeaderActions, Meter } from "@/components/native";
import { GlassButton } from "@/components/ui/GlassButton";
import { useToast } from "@/components/ui/Toast";
import { localUri, photosAvailable, pickFiles, pickPhotos } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { addPicked, behind, clearExamples, driveOnline, fileStep, runSummary, runSync, useStore } from "@/lib/store";
import { formatBytes, type Step, type VaultFile } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { hairline, radius, space, useThemeColors } from "@/lib/theme";

const isImage = (name: string) => /\.(jpe?g|png|heic|heif|gif|webp)$/i.test(name);

function Row({ file, step, onPress }: { file: VaultFile; step: Step; onPress: () => void }) {
  const c = useThemeColors();
  const state = step === "same" ? "backed up" : step === "changed" ? "changed, waiting" : "waiting";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${file.name}, ${formatBytes(file.size)}, ${state}`}
      onPress={onPress}
      className="min-h-[64px] flex-row items-center gap-item px-margin active:bg-secondary"
    >
      <View
        className="items-center justify-center overflow-hidden bg-secondary"
        style={{ width: 40, height: 40, borderRadius: radius.control }}
      >
        {file.uri && isImage(file.name) ? (
          <Image source={{ uri: localUri(file.name, file.uri) }} style={{ width: 40, height: 40 }} contentFit="cover" transition={200} />
        ) : (
          <SymbolView {...symbolProps(file.kind === "photo" ? "photo" : "doc")} size={22} tintColor={c.mutedForeground} />
        )}
      </View>
      <View className="flex-1 gap-[2px]">
        <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>
          {file.name}
        </Text>
        <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] }}>
          {formatBytes(file.size)}
        </Text>
      </View>
      {step === "same" ? (
        <SymbolView {...symbolProps("checkmark.circle.fill")} size={22} tintColor={c.accent} />
      ) : (
        <Text style={{ fontSize: 15, fontWeight: "500", color: c.waiting }}>{step === "changed" ? "Changed" : "Waiting"}</Text>
      )}
    </Pressable>
  );
}

export default function VaultScreen() {
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();

  const online = s.drives.filter(driveOnline);
  const rows = useMemo(() => {
    const order: Record<Step, number> = { new: 0, changed: 1, same: 2 };
    const targets = online.length ? online : s.drives;
    return s.files
      .map((file) => ({ file, step: fileStep(file, targets, s.encrypt) }))
      .sort((a, b) => order[a.step] - order[b.step] || b.file.updatedAt - a.file.updatedAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.files, s.drives, s.encrypt, online.length]);
  const waiting = rows.filter((r) => r.step !== "same").length;

  const bays: Bay[] = s.drives.map((d) => ({
    id: d.id,
    name: d.name,
    light: !online.includes(d) ? "off" : behind(s, d) > 0 ? "waiting" : "ok",
  }));

  const lastSync = Math.max(0, ...s.drives.map((d) => d.lastSyncAt ?? 0));
  const headline = s.sync
    ? "Backing up"
    : s.drives.length === 0
      ? "Add a drive to back up to"
      : online.length === 0
        ? "Plug in a drive"
        : s.files.length === 0
          ? "Nothing to back up yet"
          : waiting > 0
            ? `${plural(waiting, "file")} waiting`
            : `All ${plural(s.files.length, "file")} backed up`;
  const detail = s.sync
    ? "Keep the drive plugged in."
    : s.lastRun
      ? runSummary(s.lastRun)
      : lastSync
        ? `Last backup ${when(lastSync)}`
        : s.drives.length === 0
          ? "A flash drive or hard drive, plugged into this iPhone."
          : undefined;

  async function add(kind: "photos" | "files") {
    if (kind === "photos" && !photosAvailable) {
      toast.show({ message: "Photos can't be opened in this version of the app yet" });
      return;
    }
    try {
      const picked = kind === "photos" ? await pickPhotos() : await pickFiles();
      if (picked.length === 0) return;
      const n = await addPicked(picked);
      const parts = [
        n.added ? `${n.added} added` : "",
        n.changed ? `${n.changed} changed` : "",
        n.unchanged ? `${n.unchanged} unchanged and skipped` : "",
      ].filter(Boolean);
      toast.show({ message: parts.join(", ") });
    } catch {
      toast.show({ message: "Those couldn't be added. Try again." });
    }
  }

  async function sync() {
    const run = await runSync();
    if (run && !run.failed) success();
  }

  const barHeight = 50 + space.item;

  return (
    <View className="flex-1 bg-background">
      <HeaderActions
        actions={[
          {
            icon: "plus",
            label: "Add",
            menu: [
              { label: "Photos", icon: "photo", onPress: () => add("photos") },
              { label: "Files", icon: "doc", onPress: () => add("files") },
            ],
          },
          { icon: "externaldrive", android: "hard_drive", label: "Drives", onPress: () => router.push("/drives") },
        ]}
      />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.file.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ ...readable, flexGrow: 1, paddingBottom: insets.bottom + barHeight + space.pause }}
        ListHeaderComponent={
          <View className="px-margin pt-stack" style={{ paddingBottom: space.item }}>
            <Enclosure bays={bays} busy={!!s.sync} headline={headline} detail={detail} />
            {s.example ? (
              <View className="flex-row items-center justify-between pt-inset">
                <Text className="flex-1 text-muted-foreground" style={{ fontSize: 15 }}>
                  Example files and drives
                </Text>
                <Quiet label="Clear" onPress={clearExamples} />
              </View>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: hairline, marginLeft: space.margin + 40 + space.item, backgroundColor: c.border }} />}
        renderItem={({ item }) => <Row file={item.file} step={item.step} onPress={() => router.push(`/file/${item.file.id}`)} />}
        ListEmptyComponent={
          <View className="flex-1 justify-center gap-item px-margin pb-group">
            <EmptyState title="No files yet" description="Add the photos and files you want kept safe." />
            <View className="flex-row justify-center gap-item">
              <Quiet label="Add photos" onPress={() => add("photos")} />
              <Quiet label="Add files" onPress={() => add("files")} />
            </View>
          </View>
        }
      />
      {s.sync || s.drives.length === 0 || online.length === 0 || waiting > 0 ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
          <LinearGradient
            pointerEvents="none"
            colors={[`${c.background}00`, c.background, c.background]}
            locations={[0, 0.45, 1]}
            style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: -space.group }}
          />
          <View style={{ ...readable, paddingHorizontal: space.margin, paddingBottom: insets.bottom + space.item }}>
            {s.sync ? (
              <View className="gap-stack rounded-card bg-card p-inset" style={{ borderWidth: hairline, borderColor: c.border }}>
                <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 15 }}>
                  {s.sync.name ? `Copying ${s.sync.name}` : "Checking what changed"}
                </Text>
                <Meter
                  bare
                  kind="bar"
                  label="Backup progress"
                  value={s.sync.done}
                  max={Math.max(1, s.sync.total)}
                  valueText={`${s.sync.done} of ${s.sync.total} copies written`}
                />
              </View>
            ) : s.drives.length === 0 || online.length === 0 ? (
              <GlassButton prominent fullWidth tint={c.primary} label={s.drives.length === 0 ? "Add a drive" : "Check drives"} onPress={() => router.push("/drives")} />
            ) : (
              <GlassButton prominent fullWidth tint={c.primary} systemImage="arrow.triangle.2.circlepath" label={`Back up ${plural(waiting, "file")}`} onPress={sync} />
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}
