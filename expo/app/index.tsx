import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Enclosure, type Bay } from "@/components/Enclosure";
import { Quiet } from "@/components/Quiet";
import { EmptyState, HeaderActions, Meter } from "@/components/native";
import { GlassButton } from "@/components/ui/GlassButton";
import { Input } from "@/components/ui/Input";
import { useToast, useToastClearance } from "@/components/ui/Toast";
import { listFiles } from "@/lib/browse";
import { folderAccessKept, keepScreenOn, libraryAvailable, photosAvailable, WrongPlace, pickFiles, pickFolder, pickPhotos, thumbUri } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { askBringBack, askRelink, askSameId, askWhere, deletedMessage, settleDriveSettings } from "@/lib/ask";
import { driveTrouble, addFolder, deletedInFolder, foldersToChoose, addLibrary, addPicked, behind, chooseDrive, driveOnline, refreshLibrary, recheckPhone, deleteFiles, photosAmong, runSummary, runSync, stopSync, sealedOf, selectDrive, setPlain, stepOn, targetDrive, trashWaiting, driveOnly, deletedElsewhere, useStore } from "@/lib/store";
import { backupQueue, filePath, formatBytes, isPlain, type Step, type VaultFile } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { useDriveWatch } from "@/lib/drive-watch";
import { hairline, radius, space, useThemeColors } from "@/lib/theme";
import { gallery, wrongPlace } from "@/lib/words";

const isImage = (name: string) => /\.(jpe?g|png|heic|heif|gif|webp)$/i.test(name);

// Rows are remembered between redraws: opening a folder or a tick of backup progress redraws only the rows that changed.
const Row = memo(function Row({ file, step, inFolder, plain, older, picked, onPress, onLongPress }: { file: VaultFile; step: Step; inFolder?: boolean; plain?: boolean; older?: number; picked?: boolean; onPress: (file: VaultFile) => void; onLongPress?: (file: VaultFile) => void }) {
  const c = useThemeColors();
  const state = step === "same" ? "backed up" : step === "changed" ? "changed, waiting" : "waiting";
  const folder = !inFolder && file.path && file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
  return (
    <Pressable
      accessibilityRole={picked === undefined ? "button" : "checkbox"}
      aria-checked={picked}
      accessibilityLabel={`${file.name}, ${state}${plain ? ", not encrypted" : ""}`}
      onPress={() => onPress(file)}
      onLongPress={onLongPress ? () => onLongPress(file) : undefined}
      className="min-h-[64px] flex-row items-center gap-item px-margin active:bg-secondary"
    >
      <View
        className="items-center justify-center overflow-hidden bg-secondary"
        style={{ width: 40, height: 40, borderRadius: radius.control }}
      >
        {file.uri && (file.assetId || isImage(file.name)) ? (
          <Image source={{ uri: thumbUri(file) }} recyclingKey={file.id} priority="low" style={{ width: 40, height: 40 }} contentFit="cover" transition={100} />
        ) : (
          <SymbolView {...symbolProps(file.kind === "photo" ? "photo" : "doc")} size={22} tintColor={c.mutedForeground} />
        )}
      </View>
      <View className="flex-1 gap-[2px]">
        <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>
          {file.name}
        </Text>
        <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] }}>
          {[folder ? folder : file.size ? formatBytes(file.size) : file.assetId ? "Photo library" : "", plain ? "Not encrypted" : "", older ? (older === 1 ? "1 older copy" : `${older} older copies`) : ""].filter(Boolean).join(" · ")}
        </Text>
      </View>
      {picked !== undefined ? (
        <SymbolView {...symbolProps(picked ? "checkmark.circle.fill" : "circle")} size={24} tintColor={picked ? c.destructive : c.mutedForeground} />
      ) : step === "same" ? (
        <SymbolView {...symbolProps("checkmark.circle.fill")} size={22} tintColor={c.ok} />
      ) : (
        <Text style={{ fontSize: 15, fontWeight: "500", color: c.waiting }}>{step === "changed" ? "Changed" : "Waiting"}</Text>
      )}
    </Pressable>
  );
});

const FolderRow = memo(function FolderRow({ name, count, waiting, open, plain, picked, onPress, onLongPress }: { name: string; count: number; waiting: number; open: boolean; plain?: boolean; picked?: boolean; onPress: (name: string) => void; onLongPress?: (name: string) => void }) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole={picked === undefined ? "button" : "checkbox"}
      aria-checked={picked}
      accessibilityState={picked === undefined ? { expanded: open } : undefined}
      accessibilityLabel={`${name}, ${plural(count, "file")}, ${waiting ? `${waiting} waiting` : "all backed up"}${plain ? ", not encrypted" : ""}`}
      onPress={() => onPress(name)}
      onLongPress={onLongPress ? () => onLongPress(name) : undefined}
      className="min-h-[64px] flex-row items-center gap-item px-margin active:bg-secondary"
    >
      <View className="items-center justify-center bg-secondary" style={{ width: 40, height: 40, borderRadius: radius.control }}>
        {/* Drawn afresh (the key) when the folder opens or closes: Android can drop an icon that is changed in place. */}
        <SymbolView key={open ? "open" : "closed"} {...symbolProps(open ? "folder.fill" : "folder")} size={22} tintColor={c.mutedForeground} />
      </View>
      <View className="flex-1 gap-[2px]">
        <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 17, lineHeight: 22, fontWeight: "600" }}>
          {name}
        </Text>
        <Text style={{ fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"], color: waiting ? c.waiting : c.mutedForeground }}>
          {waiting ? `${waiting} of ${count} waiting` : plural(count, "file")}{plain ? " · Not encrypted" : ""}
        </Text>
      </View>
      {picked !== undefined ? (
        <SymbolView {...symbolProps(picked ? "checkmark.circle.fill" : "circle")} size={24} tintColor={picked ? c.destructive : c.mutedForeground} />
      ) : (
        <SymbolView key={open ? "open" : "closed"} {...symbolProps(open ? "chevron.down" : "chevron.right")} size={16} tintColor={c.mutedForeground} />
      )}
    </Pressable>
  );
});

export default function VaultScreen() {
  const s = useStore();
  useDriveWatch();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();

  useEffect(refreshLibrary, []);

  const online = s.drives.filter(driveOnline);
  const target = targetDrive(s);
  const rows = useMemo(() => {
    const order: Record<Step, number> = { new: 0, changed: 1, same: 2 };
    return s.files
      .map((file) => ({ file, step: (target ? stepOn(file, target, s) : "new") as Step }))
      .sort((a, b) => order[a.step] - order[b.step] || b.file.updatedAt - a.file.updatedAt);
  }, [s.files, target, s.encrypt, s.plain]);
  const waiting = rows.filter((r) => r.step !== "same").length;
  // Files deleted on this phone that the drive in use has not moved to its trash yet.
  const toTrash = target ? trashWaiting(s, target) : 0;
  // Plugged-in drives with something waiting: more than one, and they can all be backed up in a row.
  const due = backupQueue(s.drives, target?.id, (d) => online.includes(d), (d) => behind(s, d) > 0 || trashWaiting(s, d) > 0);
  // Which drive of a "back up all" is being done. Null when not backing up all.
  const [round, setRound] = useState<{ n: number; of: number } | null>(null);
  // What is being added right now, shown while a big folder or a long list of files is taken in.
  const [adding, setAdding] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const listed = useMemo(() => listFiles(rows, query, open), [rows, query, open]);
  // Choosing files to take out of the app. Null when not choosing.
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const inFolder = (name: string) =>
    rows.filter((r) => { const p = r.file.path ?? r.file.name; return p.slice(0, Math.max(0, p.lastIndexOf("/"))) === name; }).map((r) => r.file.id);
  const pick = (ids: string[]) =>
    setPicked((was) => {
      const next = new Set(was ?? []);
      const all = ids.every((id) => next.has(id));
      for (const id of ids) all ? next.delete(id) : next.add(id);
      return next;
    });
  // What "Select all" covers: every file, or only the matches while searching.
  const reach = useMemo(
    () => (query.trim() ? listed.flatMap((r) => (r.type === "folder" ? [] : [r.row.file.id])) : rows.map((r) => r.file.id)),
    [query, listed, rows],
  );
  const allPicked = !!picked && reach.length > 0 && reach.every((id) => picked.has(id));
  const startPicking = (ids: string[]) => { if (!picked && !s.sync) setPicked(new Set(ids)); };
  async function deletePicked() {
    if (!picked || picked.size === 0) return;
    const ids = [...picked];
    const { photos, unsaved } = photosAmong(s, ids);
    const where = await askWhere(ids.length, photos, unsaved);
    if (!where) return;
    const result = await deleteFiles(ids, where);
    if (!result) {
      toast.show({ message: "Nothing was deleted." });
      return;
    }
    setPicked(null);
    toast.show({
      message: deletedMessage(result.count, where, photos),
      action: result.undo ? { label: "Undo", onPress: result.undo } : undefined,
    });
  }
  // Leaving the chosen files readable on the drives, or encrypting them again when they all already are.
  const chosen = picked ? s.files.filter((f) => picked.has(f.id)) : [];
  const allPlain = chosen.length > 0 && chosen.every((f) => !sealedOf(s, f));
  function plainPicked() {
    if (chosen.length === 0) return;
    const undo = setPlain(chosen.map(filePath), !allPlain);
    setPicked(null);
    toast.show({
      message: allPlain
        ? `${plural(chosen.length, "file")} will be encrypted at the next backup`
        : `${plural(chosen.length, "file")} will be left readable at the next backup`,
      action: { label: "Undo", onPress: undo },
    });
  }
  const toggle = (name: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(name)) next.add(name);
      return next;
    });

  // The rows keep the same tap handlers from one redraw to the next, so they are not redrawn for nothing; the ref holds what a tap does right now.
  const taps = useRef({ file: (_: VaultFile) => {}, holdFile: (_: VaultFile) => {}, folder: (_: string) => {}, holdFolder: (_: string) => {} });
  taps.current = {
    file: (f) => (picked ? pick([f.id]) : router.push(`/file/${f.id}`)),
    holdFile: (f) => startPicking([f.id]),
    folder: (name) => (picked ? pick(inFolder(name)) : toggle(name)),
    holdFolder: (name) => startPicking(inFolder(name)),
  };
  const tapFile = useCallback((f: VaultFile) => taps.current.file(f), []);
  const holdFile = useCallback((f: VaultFile) => taps.current.holdFile(f), []);
  const tapFolder = useCallback((name: string) => taps.current.folder(name), []);
  const holdFolder = useCallback((name: string) => taps.current.holdFolder(name), []);

  const bays: Bay[] = s.drives.map((d) => ({
    id: d.id,
    name: d.name,
    selected: d.id === target?.id,
    light: !online.includes(d) ? "off" : behind(s, d) > 0 || trashWaiting(s, d) > 0 ? "waiting" : "ok",
  }));

  // A real drive the app can't get into right now: unplugged, or the app has restarted since it was chosen.
  const again = target ? undefined : (s.drives.find((d) => d.id === s.selected && d.kind === "folder") ?? s.drives.find((d) => d.kind === "folder"));
  // Where "Restore" leads: what is on the drive in use, older copies included.
  const restoreFrom = target ?? again ?? s.drives[0];
  // Files on that drive that this phone does not hold, such as ones another phone added.
  const incoming = restoreFrom && !picked ? driveOnly(s, restoreFrom).length : 0;
  const elsewhere = restoreFrom && !picked ? deletedElsewhere(s, restoreFrom).length : 0;
  async function reconnect() {
    if (s.reading) return;
    try {
      // A new or replacement phone is offered the drive's settings straight away; backing out leaves it for the next backup.
      if (await chooseDrive(again?.id, askSameId, askRelink)) await settleDriveSettings();
      // A drive whose list is damaged is still added, and the way to rebuild the list is said.
      const note = driveTrouble();
      if (note) toast.show({ message: note });
    } catch (e) {
      toast.show({ message: e instanceof WrongPlace ? wrongPlace : "That folder couldn't be opened. Check the drive is plugged in and try again." });
    }
  }

  // The drive that is plugged in is the one used, whichever was tapped or used last; the person is told when it turns up.
  const targetId = target?.id;
  const had = useRef<string | undefined>(targetId);
  useEffect(() => {
    const before = had.current;
    had.current = targetId;
    if (!target || s.sync || round) return;
    if (s.selected !== target.id) selectDrive(target.id);
    if (!before && folderAccessKept && target.kind === "folder") toast.show({ message: `${target.name} found.`, symbol: "checkmark.circle" });
  }, [targetId]);
  function choose(id: string) {
    const drive = s.drives.find((d) => d.id === id);
    if (drive && target && drive.id !== target.id && !driveOnline(drive)) {
      toast.show({ message: `${drive.name} isn't plugged in, so ${target.name} stays the drive in use.` });
      return;
    }
    selectDrive(id);
  }

  const headline = s.reading
    ? `Reading ${s.reading}`
    : s.sync
    ? `Backing up to ${target?.name ?? "the drive"}${round ? ` (drive ${round.n} of ${round.of})` : ""}`
    : s.drives.length === 0
      ? "Add a drive to back up to"
      : !target
        ? again ? (folderAccessKept ? (s.drives.length > 1 ? "Looking for your drives" : `Looking for ${again.name}`) : `Choose ${again.name} again`) : "Plug in a drive"
        : waiting > 0
          ? `${plural(waiting, "file")} waiting for ${target.name}`
          : toTrash > 0
            ? `${plural(toTrash, "deleted file")} to move to the trash on ${target.name}`
            : s.files.length === 0
              ? "Nothing to back up yet"
            : `${target.name} has all ${plural(s.files.length, "file")}`;
  const detail = s.sync
    ? round ? "Keep every drive plugged in." : "Keep the drive plugged in."
    : !target && again
      ? folderAccessKept
        ? "Plug a drive in: the app finds it and opens it by itself, whichever one it is. If it doesn't, choose its folder again."
        : "Each time the app starts, the iPhone asks you to pick the drive's folder once more. Plug it in and pick the same folder as before."
    : s.lastRun && s.lastRun.drive === target?.name
      ? runSummary(s.lastRun)
      : target?.lastSyncAt
        ? `Last backup ${when(target.lastSyncAt)}`
        : s.drives.length === 0
          ? "A flash drive or hard drive, plugged into this phone."
          : s.drives.length > 1
            ? "One drive at a time. Tap a drive to choose it, or back up all that are plugged in."
            : undefined;

  const counted = (n: { added: number; changed: number; unchanged: number }) =>
    [n.added ? `${n.added} added` : "", n.changed ? `${n.changed} changed` : "", n.unchanged ? `${n.unchanged} unchanged and skipped` : ""]
      .filter(Boolean)
      .join(", ");

  async function add(kind: "photos" | "files" | "folder") {
    if (kind === "photos" && !photosAvailable) {
      toast.show({ message: "Photos can't be opened in this version of the app yet" });
      return;
    }
    if (adding) return;
    try {
      if (kind !== "folder") {
        const picked = kind === "photos" ? await pickPhotos() : await pickFiles();
        if (picked.length === 0) return;
        setAdding(`Adding ${plural(picked.length, kind === "photos" ? "photo" : "file")}`);
        toast.show({ message: counted(await addPicked(picked)) || "Nothing new" });
        return;
      }
      const folder = await pickFolder((n) => setAdding(n > 0 ? `Reading the folder: ${plural(n, "file")} so far` : "Reading the folder"));
      if (folder.items.length === 0) return;
      setAdding(`Adding ${plural(folder.items.length, "file")}`);
      // Files deleted in the app earlier that are still in the folder do not come back without a question.
      const doubted = deletedInFolder(folder).length;
      const bringBack = doubted > 0 ? await askBringBack(doubted) : true;
      const { counts, removed } = await addFolder(folder, bringBack);
      const left = doubted > 0 && !bringBack ? `${plural(doubted, "file")} you deleted earlier ${doubted === 1 ? "stays" : "stay"} deleted` : "";
      const gone = removed ? `${plural(removed.count, "file")} no longer in the folder ${removed.count === 1 ? "moves" : "move"} to the trash at the next backup` : "";
      toast.show({
        message: [counted(counts), left, gone].filter(Boolean).join(". ") || "Nothing new",
        action: removed?.undo ? { label: "Undo", onPress: removed.undo } : undefined,
      });
    } catch (e) {
      toast.show({ message: e instanceof WrongPlace ? wrongPlace : "Those couldn't be added. Try again." });
    } finally {
      setAdding(null);
    }
  }

  // Pulling the list down looks at the photo library again: photos taken or deleted since.
  async function pulled() {
    if (checking) return;
    setChecking(true);
    try {
      const found = await recheckPhone();
      if (!found) return;
      const parts = [found.added > 0 ? `${plural(found.added, "file")} added` : "", found.changed > 0 ? `${plural(found.changed, "file")} changed` : "", found.gone > 0 ? `${plural(found.gone, "file")} no longer on this phone` : ""].filter(Boolean);
      // Removed in the app but still on the phone: a pull leaves them out, and says so instead of looking like it missed them.
      const held = found.held > 0 ? `${plural(found.held, "photo")} you removed in the app ${found.held === 1 ? "is" : "are"} still on this phone and ${found.held === 1 ? "stays" : "stay"} out. Add ${found.held === 1 ? "it" : "them"} again with the + button` : "";
      // What was looked at is said, so "nothing new" never covers photos that weren't checked.
      const nothing = found.photos === "looked" ? "Nothing new, changed or deleted in your photos" : "";
      const photos =
        found.photos === "denied" ? "Photos weren't looked at: photo access is off in Settings"
        : found.photos === "failed" ? "Your photos couldn't be read. Try again"
        : found.photos === "off" ? "Pulling down looks at your photos once All photos is added with the + button. A folder is added again with the + button to pick up what changed in it"
        : "";
      toast.show({ message: [parts.join(", ") || nothing, photos, held].filter(Boolean).join(". ").replace(/\.\.$/, ".") });
    } finally {
      setChecking(false);
    }
  }

  async function allPhotos() {
    if (!libraryAvailable) {
      toast.show({ message: "Your whole photo library can only be added on your phone" });
      return;
    }
    if (adding) return;
    setAdding("Reading your photo library");
    try {
      const result = await addLibrary();
      if (!result.counts) toast.show({ message: "Allow access to all photos in Settings to back them up" });
      else if (result.status === "limited") toast.show({ message: `${counted(result.counts) || "Nothing new"}. Only the photos you allowed; choose Full Access in Settings for the rest.` });
      else {
        const gone = result.gone > 0 ? `${plural(result.gone, "photo")} deleted from ${gallery} ${result.gone === 1 ? "moves" : "move"} to the trash at the next backup` : "";
        toast.show({ message: [counted(result.counts), gone].filter(Boolean).join(". ") || "No photos found" });
      }
    } catch {
      toast.show({ message: "Your photos couldn't be read. Try again." });
    } finally {
      setAdding(null);
    }
  }

  async function sync() {
    // Phones sharing a drive use the same settings: a difference another phone made is settled before anything is written.
    const settled = await settleDriveSettings();
    if (settled === "cancel") return;
    if (settled === "failed") {
      toast.show({ message: "The settings couldn't be saved on the drive. Check the cable, then back up again." });
      return;
    }
    const run = await runSync();
    if (run && !run.failed && !run.stopped) success();
  }

  // Every plugged-in drive with something waiting, one after another. A drive that stops does not hold up the rest.
  // Set by Stop during a round of drives, so the drives still waiting are left alone too.
  const halt = useRef(false);
  const [halting, setHalting] = useState(false);
  function stop() {
    halt.current = true;
    setHalting(true);
    stopSync();
  }
  useEffect(() => {
    if (!s.sync && !round) setHalting(false);
  }, [s.sync, round]);

  async function syncAll() {
    if (round || s.sync || due.length === 0) return;
    const queue = due;
    const first = s.selected;
    const stopped: string[] = [];
    let finished = 0;
    let halted = false;
    halt.current = false;
    // Held for the whole round, so the screen does not time out in the gap between two drives.
    keepScreenOn("round", true);
    try {
      for (let i = 0; i < queue.length; i++) {
        const drive = queue[i];
        if (halt.current) break;
        if (!driveOnline(drive)) {
          stopped.push(drive.name);
          continue;
        }
        selectDrive(drive.id);
        setRound({ n: i + 1, of: queue.length });
        // Each drive carries its own settings, so each is asked about before anything is written to it.
        const settled = await settleDriveSettings(drive.id);
        if (settled === "cancel") break;
        if (settled === "failed") {
          stopped.push(drive.name);
          continue;
        }
        const run = await runSync();
        if (!run) break;
        if (run.stopped) halt.current = true;
        else if (run.failed) stopped.push(drive.name);
        else finished++;
      }
    } finally {
      halted = halt.current;
      halt.current = false;
      keepScreenOn("round", false);
      setRound(null);
      if (first) selectDrive(first);
    }
    if (halted) {
      toast.show({ message: `You stopped the backup. ${finished} of ${plural(queue.length, "drive")} finished; what was copied is kept.` });
    } else if (finished === queue.length) {
      success();
      toast.show({ message: `Backed up to all ${queue.length} drives.` });
    } else {
      const which = stopped.length > 0 ? ` ${stopped.join(", ")} stopped: check the cable and the power, then back up again.` : "";
      toast.show({ message: `Backed up to ${finished} of ${plural(queue.length, "drive")}.${which}` });
    }
  }

  // Folders stay where they are; one the phone has let go of has to be chosen again before its files can be read.
  const reopen = s.sync || picked ? [] : foldersToChoose(s);

  // The link to back up every plugged-in drive, shown above the button.
  const offerAll = !picked && !s.sync && !s.reading && !round && !!target && due.length > 1;
  const extra = picked && s.encrypt ? 56 : offerAll && (waiting > 0 || toTrash > 0) ? 56 : 0;
  const barHeight = 50 + space.item;
  // A message rises above the button at the bottom instead of covering it.
  const barShown = Boolean(adding || picked || s.sync || s.reading || round || !target || waiting > 0 || toTrash > 0 || offerAll);
  useToastClearance(barShown ? barHeight + space.item + extra : 0);

  return (
    <KeyboardAvoidingView className="bg-background" style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <HeaderActions
        actions={picked ? [{ icon: "xmark", label: "Done", onPress: () => setPicked(null) }] : [
          {
            icon: "plus",
            label: "Add",
            menu: [
              { label: "All photos", icon: "photo.on.rectangle", onPress: allPhotos },
              { label: "Choose photos", icon: "photo", onPress: () => add("photos") },
              { label: "A folder", icon: "folder", onPress: () => add("folder") },
              { label: "Files", icon: "doc", onPress: () => add("files") },
            ],
          },
          { icon: "externaldrive", android: "hard_drive", label: "Drives", onPress: () => router.push("/drives") },
        ]}
      />
      <FlatList
        data={listed}
        keyExtractor={(r) => r.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={7}
        refreshControl={<RefreshControl refreshing={checking} onRefresh={pulled} tintColor={c.mutedForeground} colors={[c.mutedForeground]} progressBackgroundColor={c.card} />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ ...readable, flexGrow: 1, paddingBottom: insets.bottom + barHeight + space.pause + extra }}
        ListHeaderComponent={
          <View className="px-margin pt-stack" style={{ paddingBottom: space.item }}>
            <Enclosure bays={bays} busy={!!s.sync || !!s.reading} headline={headline} detail={detail} onSelect={choose} />
            {s.files.length > 0 ? (
              <Input
                className="mt-inset"
                value={query}
                onChangeText={setQuery}
                placeholder="Search files and folders"
                accessibilityLabel="Search files and folders"
                autoCapitalize="none"
                autoCorrect={false}
                clearButtonMode="while-editing"
                returnKeyType="search"
              />
            ) : null}
            {(s.files.length > 0 || restoreFrom) && !s.sync ? (
              <View className="flex-row items-center gap-item pt-inset">
                <Text className="flex-1 text-muted-foreground" style={{ fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] }}>
                  {picked ? `${picked.size} of ${s.files.length} selected` : s.files.length > 0 ? plural(s.files.length, "file") : ""}
                </Text>
                {picked ? (
                  <>
                    <Quiet label={allPicked ? "Select none" : "Select all"} onPress={() => setPicked(new Set(allPicked ? [] : reach))} />
                    <Quiet label="Done" onPress={() => setPicked(null)} />
                  </>
                ) : (
                  <>
                    {restoreFrom ? <Quiet label="Restore" onPress={() => router.push(`/drive/${restoreFrom.id}`)} /> : null}
                    {restoreFrom ? <Quiet label="Trash" onPress={() => router.push(`/trash/${restoreFrom.id}`)} /> : null}
                    {s.files.length > 0 ? <Quiet label="Select" onPress={() => setPicked(new Set<string>())} /> : null}
                  </>
                )}
              </View>
            ) : null}
            {reopen.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => add("folder")}
                className="mt-inset min-h-[52px] flex-row items-center gap-stack rounded-control bg-secondary px-4 py-stack active:opacity-70"
              >
                <Text className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
                  {folderAccessKept
                    ? reopen.length === 1
                      ? `The folder “${reopen[0]}” can't be read, so a backup skips its files. If it is on a memory card, put the card back; if it was moved or deleted, choose it again.`
                      : `${reopen.length} folders can't be read, so a backup skips their files: ${reopen.join(", ")}. If they are on a memory card, put the card back; if they were moved or deleted, choose them again.`
                    : reopen.length === 1
                      ? `Choose the folder “${reopen[0]}” again so its files can be backed up`
                      : `Choose ${reopen.length} folders again so their files can be backed up: ${reopen.join(", ")}`}
                </Text>
                <Text style={{ fontSize: 15, fontWeight: "600", color: c.accent }}>Choose</Text>
              </Pressable>
            ) : null}
            {elsewhere > 0 && restoreFrom && !s.sync ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(`/deleted/${restoreFrom.id}`)}
                className="mt-inset min-h-[52px] flex-row items-center gap-stack rounded-control bg-secondary px-4 py-stack active:opacity-70"
              >
                <Text className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
                  {plural(elsewhere, "file")} you still have {elsewhere === 1 ? "was" : "were"} deleted from another phone
                </Text>
                <Text style={{ fontSize: 15, fontWeight: "600", color: c.accent }}>Choose</Text>
              </Pressable>
            ) : null}
            {incoming > 0 && restoreFrom && !s.sync ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(`/incoming/${restoreFrom.id}`)}
                className="mt-inset min-h-[52px] flex-row items-center gap-stack rounded-control bg-secondary px-4 py-stack active:opacity-70"
              >
                <Text className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
                  {plural(incoming, "file")} on {restoreFrom.name} {incoming === 1 ? "isn't" : "aren't"} on this phone
                </Text>
                <Text style={{ fontSize: 15, fontWeight: "600", color: c.accent }}>See</Text>
              </Pressable>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: hairline, marginLeft: space.margin + 40 + space.item, backgroundColor: c.border }} />}
        renderItem={({ item }) =>
          item.type === "folder" ? (
            <FolderRow
              name={item.name}
              count={item.count}
              waiting={item.waiting}
              open={item.open}
              plain={s.encrypt && isPlain(item.name, s.plain ?? [])}
              picked={picked ? inFolder(item.name).every((id) => picked.has(id)) : undefined}
              onPress={tapFolder}
              onLongPress={holdFolder}
            />
          ) : (
            <Row
              file={item.row.file}
              step={item.row.step}
              inFolder={item.inFolder}
              plain={s.encrypt && !sealedOf(s, item.row.file)}
              older={Math.max(0, ...s.drives.map((d) => d.manifest[item.row.file.path ?? item.row.file.name]?.versions.length ?? 0))}
              picked={picked ? picked.has(item.row.file.id) : undefined}
              onPress={tapFile}
              onLongPress={holdFile}
            />
          )
        }
        ListEmptyComponent={
          s.files.length > 0 ? (
            <Text className="px-margin pt-inset text-muted-foreground" style={{ fontSize: 17, lineHeight: 22 }}>
              Nothing matches “{query.trim()}”.
            </Text>
          ) : (
          <View className="flex-1 justify-center gap-item px-margin pb-group">
            <EmptyState title="No files yet" description="Add the photos and files you want kept safe." />
            <View className="flex-row justify-center gap-item">
              <Quiet label="All photos" onPress={allPhotos} />
              <Quiet label="A folder" onPress={() => add("folder")} />
              <Quiet label="Files" onPress={() => add("files")} />
            </View>
          </View>
          )
        }
      />
      {barShown ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
          <LinearGradient
            pointerEvents="none"
            colors={[`${c.background}00`, c.background, c.background]}
            locations={[0, 0.45, 1]}
            style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: -space.group }}
          />
          <View style={{ ...readable, paddingHorizontal: space.margin, paddingBottom: insets.bottom + space.item }}>
            {picked ? (
              picked.size > 0 ? (
                <View className="gap-stack">
                  {s.encrypt ? (
                    <View className="items-center">
                      <Quiet label={allPlain ? `Encrypt ${plural(picked.size, "file")} again` : `Don't encrypt ${plural(picked.size, "file")}`} onPress={plainPicked} />
                    </View>
                  ) : null}
                  <GlassButton prominent fullWidth tint={c.destructive} systemImage="trash" label={`Delete ${plural(picked.size, "file")}`} onPress={deletePicked} />
                </View>
              ) : (
                <Text className="text-center text-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
                  Tap files or folders, or Select all, to delete them{s.encrypt ? " or leave them unencrypted" : ""}. Deleted files go to the trash on your drives; for photos you choose whether {gallery} keeps them.
                </Text>
              )
            ) : adding ? (
              <View accessibilityRole="progressbar" accessibilityLabel={adding} className="min-h-[44px] flex-row items-center gap-stack rounded-card bg-card p-inset" style={{ borderWidth: hairline, borderColor: c.border }}>
                <ActivityIndicator color={c.primary} />
                <Text className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20, fontVariant: ["tabular-nums"] }}>{adding}. Keep the app open; a big folder can take a moment.</Text>
              </View>
            ) : s.reading ? (
              <View accessibilityRole="progressbar" accessibilityLabel={`Reading ${s.reading}`} className="min-h-[44px] flex-row items-center gap-stack rounded-card bg-card p-inset" style={{ borderWidth: hairline, borderColor: c.border }}>
                <ActivityIndicator color={c.primary} />
                <Text className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20 }}>Reading what is already on the drive. This can take a moment on a full drive.</Text>
              </View>
            ) : s.sync || round ? (
              <View className="gap-stack rounded-card bg-card p-inset" style={{ borderWidth: hairline, borderColor: c.border }}>
                <Text numberOfLines={1} ellipsizeMode="middle" className="text-foreground" style={{ fontSize: 15 }}>
                  {s.sync?.name ? `${s.sync.checking ? "Checking" : "Copying"} ${s.sync.name}` : s.sync ? "Checking what changed" : "Getting the next drive ready"}
                </Text>
                <Meter
                  bare
                  kind="bar"
                  label="Backup progress"
                  value={s.sync?.done ?? 0}
                  max={Math.max(1, s.sync?.total ?? 1)}
                  valueText={`${s.sync?.done ?? 0} of ${s.sync?.total ?? 0} copies written`}
                />
                {halting || s.sync?.stopping ? (
                  <Text className="text-muted-foreground" style={{ fontSize: 14, lineHeight: 19 }}>
                    Stopping once this file is finished, so nothing is left half written. A big video can take a moment.
                  </Text>
                ) : (
                  <View className="items-end">
                    <Quiet label="Stop" onPress={stop} />
                  </View>
                )}
              </View>
            ) : !target ? (
              <GlassButton prominent fullWidth tint={c.primary} label={s.drives.length === 0 ? "Add a drive" : again ? "Choose the drive again" : "Check drives"} onPress={again || s.drives.length === 0 ? reconnect : () => router.push("/drives")} />
            ) : (
              <View className="gap-stack">
                {offerAll ? (
                  <View className="items-center">
                    <Quiet label={`Back up all ${due.length} plugged-in drives`} onPress={syncAll} />
                  </View>
                ) : null}
                {waiting > 0 || toTrash > 0 ? (
                  <GlassButton prominent fullWidth tint={c.primary} systemImage="arrow.triangle.2.circlepath" label={waiting > 0 ? `Back up ${plural(waiting, "file")}` : `Move ${plural(toTrash, "file")} to the trash`} onPress={sync} />
                ) : null}
              </View>
            )}
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
