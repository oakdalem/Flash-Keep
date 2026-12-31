import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { askRelink, askSameId, settleDriveSettings } from "@/lib/ask";
import { SymbolView } from "expo-symbols";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { SegmentedControl, Stepper, Toggle } from "@/components/native";
import { DEFAULT_TOAST_SECONDS, TOAST_SECONDS } from "@/lib/toast-hold";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { clipboardAvailable, copyText, encryptionAvailable, folderAccessKept, foldersAvailable, importKey, KeyNeeded, pastedText, recoveryKey, WrongPlace } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { behind, chooseDrive, clearHistory, driveId, driveOnline, dropPlainRule, removeDrive, runDrive, runSummary, setEncrypt, setFollowing, setHide, setKeep, setToastSeconds, setTrashAuto, setTrashDays, trashDaysOf, useStore } from "@/lib/store";
import { MAX_KEEP, TRASH_CHOICES, addedFolders, keepOf } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { useDriveWatch } from "@/lib/drive-watch";
import { DISCORD_URL, GITHUB_URL, SPONSORS_URL, STAGE, openLink } from "@/lib/links";
import { hairline, space, useThemeColors } from "@/lib/theme";
import { wrongPlace } from "@/lib/words";

function Heading({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="pb-item pt-group text-foreground" style={{ fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3 }}>
      {children}
    </Text>
  );
}

/** One setting group: a row naming it and what it is set to now, which opens in place. */
function Section({ title, summary, first, children }: { title: string; summary: string; first?: boolean; children: ReactNode }) {
  const c = useThemeColors();
  const [open, setOpen] = useState(false);
  return (
    <View>
      {first ? null : <View style={{ height: hairline, backgroundColor: c.border }} />}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}, ${summary}`}
        onPress={() => setOpen(!open)}
        className="min-h-[60px] flex-row items-center gap-stack py-stack active:opacity-60"
      >
        <View className="flex-1 gap-[2px]">
          <Text className="text-foreground" style={{ fontSize: 17, lineHeight: 22, fontWeight: open ? "600" : "400" }}>{title}</Text>
          {open ? null : <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>{summary}</Text>}
        </View>
        <SymbolView {...symbolProps(open ? "chevron.up" : "chevron.down")} size={16} tintColor={c.mutedForeground} />
      </Pressable>
      {open ? <View className="gap-item pb-inset">{children}</View> : null}
    </View>
  );
}

/** One drive's backups inside Recent backups: closed until tapped, so a long history stays out of the way. */
function Fold({ title, id, summary, children }: { title: string; id?: string; summary: string; children: ReactNode }) {
  const c = useThemeColors();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}, ${summary}`}
        onPress={() => setOpen(!open)}
        className="min-h-[44px] flex-row items-center gap-stack py-inline active:opacity-60"
      >
        <View className="flex-1 gap-[2px]">
          <Text className="text-foreground" style={{ fontSize: 15, lineHeight: 20, fontWeight: "600" }}>{title}</Text>
          <Text numberOfLines={1} ellipsizeMode="middle" className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
            {open ? (id ?? summary) : id ? `${id} · ${summary}` : summary}
          </Text>
        </View>
        <SymbolView {...symbolProps(open ? "chevron.up" : "chevron.down")} size={13} tintColor={c.mutedForeground} />
      </Pressable>
      {open ? <View className="gap-inline pb-stack">{children}</View> : null}
    </View>
  );
}

export default function DrivesScreen() {
  const s = useStore();
  useDriveWatch();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const open = async (url: string) => {
    if (!(await openLink(url))) toast.show({ message: `That page couldn't be opened. The address is ${url}` });
  };
  const toast = useToast();
  const [key, setKey] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);
  const [typed, setTyped] = useState("");
  const router = useRouter();

  async function useTyped() {
    try {
      if (await importKey(typed)) {
        setEntering(false);
        setTyped("");
        setKey(null);
        toast.show({ message: "This phone now uses that key", symbol: "checkmark.circle" });
      } else toast.show({ message: "That isn't a whole key: it has 64 letters and numbers" });
    } catch {
      toast.show({ message: "The key couldn't be saved. Try again." });
    }
  }

  async function add(replace?: string) {
    if (s.reading) return;
    try {
      // A new or replacement phone is offered the drive's settings straight away; backing out leaves it for the next backup.
      if (await chooseDrive(replace, askSameId, askRelink)) await settleDriveSettings();
    } catch (e) {
      // A drive whose list of files is encrypted opens only with the key of the phone that made it.
      const keyNeeded = "This drive's list of files is encrypted with another phone's key. Under Recovery key, tap Enter a key from another phone, type that phone's key, then add the drive again.";
      toast.show({ message: e instanceof WrongPlace ? wrongPlace : e instanceof KeyNeeded ? keyNeeded : "That folder couldn't be opened. Try again." });
    }
  }

  async function copyKey() {
    if (!key) return;
    toast.show(
      (await copyText(key))
        ? { message: "Recovery key copied. Paste it where it is going, then copy something else so it doesn't stay behind.", symbol: "checkmark.circle" }
        : { message: "The key couldn't be copied. Write it down instead." },
    );
  }

  async function pasteKey() {
    const text = (await pastedText()).trim();
    if (text) setTyped(text);
    else toast.show({ message: "There is nothing copied to paste. Copy the key first, or type it." });
  }

  async function showKey() {
    try {
      const value = await recoveryKey();
      if (value) setKey(value);
      else toast.show({ message: "Encryption isn't available in this version of the app yet" });
    } catch {
      toast.show({ message: "The key couldn't be read. Try again." });
    }
  }

  const line = <View style={{ height: hairline, backgroundColor: c.border }} />;
  const small = { fontSize: 15, lineHeight: 20 };
  const days = trashDaysOf(s);
  const plainCount = (s.plain ?? []).length;
  const toastSeconds = s.toastSeconds ?? DEFAULT_TOAST_SECONDS;
  // Only where the phone keeps the way into a chosen folder is there anything to follow.
  const folders = folderAccessKept ? addedFolders(s.sources ?? {}, s.files, s.paused ?? []) : [];
  const followed = folders.filter((f) => f.following).length;
  // Recent backups, gathered under the drive each went to; drives and runs keep their newest-first order.
  const recent: { key: string; name: string; id?: string; runs: typeof s.log }[] = [];
  for (const run of s.log) {
    const to = runDrive(run, s.drives);
    const key = to ? `${to.name}|${to.id ?? ""}` : "";
    const group = recent.find((g) => g.key === key);
    if (group) group.runs.push(run);
    else recent.push({ key, name: to?.name ?? "Unknown drive", id: to?.id, runs: [run] });
  }
  const hidden = [s.hide?.names ? "Names" : "", s.hide?.sizes ? "Sizes" : "", s.hide?.dates ? "Dates" : ""].filter(Boolean);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ ...readable, paddingHorizontal: space.margin, paddingBottom: insets.bottom + space.group }}
    >
      <Text className="pt-stack text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
        Each drive holds its own full copy. A backup goes to the one you choose on the first screen.
      </Text>

      <View className="pt-inset">
        {s.drives.map((drive, i) => {
          const online = driveOnline(drive);
          const missing = behind(s, drive);
          const status =
            drive.kind === "practice"
              ? missing ? `${plural(missing, "file")} behind` : "Up to date"
              : !online
                ? folderAccessKept ? "Plug it in" : "Plug it in, then choose it again"
                : missing ? `${plural(missing, "file")} behind` : "Up to date";
          return (
            <View key={drive.id}>
              {i > 0 ? line : null}
              <View className="gap-stack py-stack">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${drive.name}, ${status}, see what is on it`}
                  onPress={() => router.push(`/drive/${drive.id}`)}
                  className="min-h-[44px] flex-row items-center gap-stack active:opacity-60"
                >
                  <View className="flex-1 gap-[2px]">
                    <Text className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>{drive.name}</Text>
                    {driveId(drive) ? (
                      <Text numberOfLines={1} ellipsizeMode="middle" className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>{driveId(drive)}</Text>
                    ) : null}
                    <Text style={{ fontSize: 15, lineHeight: 20, color: status === "Up to date" ? c.ok : online ? c.waiting : c.mutedForeground }}>{status}</Text>
                  </View>
                  <SymbolView {...symbolProps("chevron.right")} size={16} tintColor={c.mutedForeground} />
                </Pressable>
                <View className="flex-row flex-wrap gap-stack">
                  {drive.kind === "folder" && !online ? <Quiet label="Choose again" onPress={() => add(drive.id)} /> : null}
                  <Quiet
                    destructive
                    label="Remove"
                    onPress={() => {
                      const undo = removeDrive(drive.id);
                      toast.show({ message: `${drive.name} removed`, action: { label: "Undo", onPress: undo } });
                    }}
                  />
                </View>
              </View>
            </View>
          );
        })}
        <View className="items-start pt-item">
          {s.reading ? (
            <View accessibilityRole="progressbar" accessibilityLabel={`Reading ${s.reading}`} className="min-h-[44px] flex-row items-center gap-stack">
              <ActivityIndicator color={c.primary} />
              <Text className="flex-1 text-foreground" style={small}>Reading {s.reading}. This can take a moment on a full drive.</Text>
            </View>
          ) : (
            <Quiet label={foldersAvailable ? "Add a drive" : "Add a practice drive"} onPress={() => add()} />
          )}
          {!foldersAvailable ? (
            <Text className="pt-stack text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
              Real drives can only be chosen on your phone. A practice drive writes nothing.
            </Text>
          ) : null}
        </View>
      </View>

      <Heading>Settings</Heading>
      <Section first title="Older versions" summary={keepOf(s.keep) === 0 ? "None kept" : `${plural(keepOf(s.keep), "older version")} kept per file`}>
        <Stepper
          label="Older versions kept"
          detail={`0 to ${MAX_KEEP} per file. A lower number applies the next time a file changes.`}
          value={keepOf(s.keep)}
          min={0}
          max={MAX_KEEP}
          onChange={setKeep}
        />
      </Section>

      <Section title="Trash" summary={`${days} days, ${s.trashAuto ? "then deleted automatically" : "then deleted by hand"}`}>
        <Text className="text-muted-foreground" style={small}>How long a deleted file can still be put back.</Text>
        <SegmentedControl
          options={TRASH_CHOICES.map((n) => ({ label: `${n} days`, value: String(n) }))}
          value={String(days)}
          onChange={(v) => setTrashDays(Number(v))}
        />
        <Toggle
          label="Delete automatically"
          detail={s.trashAuto ? `Backups delete for good after ${days} days. This can't be undone.` : "Off: you delete for good yourself on a drive's Trash screen."}
          value={!!s.trashAuto}
          onChange={setTrashAuto}
        />
      </Section>

      <Section title="Encryption" summary={!s.encrypt ? "Off" : plainCount ? `On, ${plural(plainCount, "item")} left unencrypted` : "On"}>
        <Toggle
          label="Encrypt backups"
          detail={encryptionAvailable ? "Files on your drives open only with your key." : "Not available in this version of the app yet."}
          value={s.encrypt}
          onChange={(on) => {
            setEncrypt(on);
            if (!on) setKey(null);
          }}
        />
        {s.encrypt ? (
          <View>
            <Text className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>Left unencrypted</Text>
            <Text className="pt-inline text-muted-foreground" style={small}>
              {plainCount === 0
                ? "Nothing. To leave something readable, tap Select on the first screen, choose it, then “Don't encrypt”."
                : "Anyone holding the drive can open these. A folder also covers what you add to it later."}
            </Text>
            {(s.plain ?? []).map((rule, i) => (
              <View key={rule}>
                {i > 0 ? line : null}
                <View className="min-h-[52px] flex-row items-center gap-item">
                  <Text numberOfLines={1} ellipsizeMode="middle" className="flex-1 text-foreground" style={{ fontSize: 15, lineHeight: 20 }}>{rule}</Text>
                  <Quiet label="Encrypt" onPress={() => dropPlainRule(rule)} />
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </Section>

      {s.encrypt ? (
        <Section title="Recovery key" summary="Show it, or enter one from another phone">
          {key ? (
            <View className="rounded-card bg-card p-inset" style={{ borderWidth: hairline, borderColor: c.border }}>
              <Text selectable className="text-foreground" style={{ fontSize: 17, lineHeight: 26, fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontVariant: ["tabular-nums"] }}>
                {key}
              </Text>
              {clipboardAvailable ? (
                <View className="items-start" style={{ marginTop: space.stack }}>
                  <Quiet label="Copy" onPress={copyKey} />
                </View>
              ) : null}
            </View>
          ) : (
            <View className="items-start">
              <Quiet label="Show recovery key" onPress={showKey} />
            </View>
          )}
          <Text className="text-muted-foreground" style={small}>
            Write it down and keep it away from the drives. Without it nobody can open the encrypted copies. On a new phone, enter it before adding your drives.
          </Text>
          {entering ? (
            <View className="gap-stack">
              <Input
                value={typed}
                onChangeText={setTyped}
                placeholder="Recovery key"
                autoCapitalize="characters"
                autoCorrect={false}
                multiline
                accessibilityLabel="Recovery key"
              />
              <Text style={{ ...small, color: c.waiting }}>
                This replaces this phone's own key. Copies made with the key it has now can only be opened with that one, so write it down first.
              </Text>
              <View className="flex-row gap-stack">
                <Quiet label="Use this key" onPress={useTyped} />
                {clipboardAvailable ? <Quiet label="Paste" onPress={pasteKey} /> : null}
                <Quiet label="Cancel" onPress={() => { setEntering(false); setTyped(""); }} />
              </View>
            </View>
          ) : (
            <View className="items-start">
              <Quiet label="Enter a key from another phone" onPress={() => setEntering(true)} />
            </View>
          )}
        </Section>
      ) : null}

      {s.encrypt ? (
        <Section title="Hide on the drives" summary={hidden.length ? hidden.join(", ") : "Nothing hidden"}>
          <Text className="text-muted-foreground" style={small}>
            Applies to files backed up from now on. Update the app on every phone and computer that uses your drives before switching one on.
          </Text>
          <Toggle
            label="File names"
            detail="Files sit under meaningless names in a folder called _data."
            value={!!s.hide?.names}
            onChange={(on) => setHide({ names: on })}
          />
          <Toggle
            label="File sizes"
            detail="Copies are filled out to a rounded size. Uses up to 12% more space."
            value={!!s.hide?.sizes}
            onChange={(on) => setHide({ sizes: on })}
          />
          <Toggle
            label="Dates"
            detail="Backup and trash dates are encrypted. The drive still shows when each file was written."
            value={!!s.hide?.dates}
            onChange={(on) => setHide({ dates: on })}
          />
          {hidden.length ? (
            <Text className="text-muted-foreground" style={small}>
              The drive's list of what it holds is now encrypted too, and stays encrypted on a drive even if you switch these off later.
            </Text>
          ) : null}
        </Section>
      ) : null}

      <Section title="Messages" summary={toastSeconds === 0 ? "Stay until closed" : `Stay ${toastSeconds} seconds`}>
        <Text className="text-muted-foreground" style={small}>How long a message stays at the bottom of the screen. The X always closes it.</Text>
        <SegmentedControl
          options={TOAST_SECONDS.map((n) => ({ label: n === 0 ? "Stay" : `${n} s`, value: String(n) }))}
          value={String(toastSeconds)}
          onChange={(v) => setToastSeconds(Number(v))}
        />
      </Section>

      {folders.length > 0 ? (
        <Section title="Added folders" summary={followed === folders.length ? `${plural(folders.length, "folder")} followed` : `${followed} of ${plural(folders.length, "folder")} followed`}>
          <Text className="text-muted-foreground" style={small}>
            A followed folder is looked at again when the app opens, when you pull the first screen down and before a backup. Stop following one and its files stay in the app and on your drives as they are; nothing new, changed or deleted in it is picked up.
          </Text>
          {folders.map((folder) => (
            <View key={folder.name} className="min-h-[44px] flex-row items-center gap-stack">
              <View className="flex-1 gap-[2px]">
                <Text className="text-foreground" style={{ fontSize: 16, lineHeight: 21 }}>{folder.name}</Text>
                <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>{plural(folder.files, "file")}{folder.following ? "" : ", not followed"}</Text>
              </View>
              <Quiet
                label={folder.following ? "Stop following" : "Follow again"}
                onPress={() => {
                  const on = !folder.following;
                  setFollowing(folder.name, on);
                  toast.show({
                    message: on ? `${folder.name} is followed again. Pull the first screen down to look at it now.` : `${folder.name} is no longer followed. Its files stay in the app and on your drives.`,
                    action: { label: "Undo", onPress: () => setFollowing(folder.name, !on) },
                  });
                }}
              />
            </View>
          ))}
        </Section>
      ) : null}

      {s.log.length > 0 ? (
        <Section title="Recent backups" summary={`${plural(s.log.length, "backup")}, the last on ${when(s.log[0].at)}`}>
          {recent.map((group) => (
            <Fold
              key={group.key}
              title={group.name}
              id={group.id}
              summary={`${plural(group.runs.length, "backup")}, the last ${when(group.runs[0].at)}`}
            >
              {group.runs.map((run) => (
                <View key={run.at} className="flex-row gap-stack">
                  <Text className="text-foreground" style={{ fontSize: 13, lineHeight: 18, width: 132, fontVariant: ["tabular-nums"] }}>{when(run.at)}</Text>
                  <Text className="flex-1 text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>{runSummary(run)}</Text>
                </View>
              ))}
              <View className="flex-row pt-inline">
                <Quiet
                  destructive
                  label="Clear history"
                  onPress={() => {
                    const undo = clearHistory(group.runs);
                    toast.show({ message: `Backup history of ${group.name} cleared. Nothing on the drive was changed.`, action: { label: "Undo", onPress: undo } });
                  }}
                />
              </View>
            </Fold>
          ))}
          {recent.length > 1 ? (
            <View className="flex-row pt-inline">
              <Quiet
                destructive
                label="Clear all history"
                onPress={() => {
                  const undo = clearHistory();
                  toast.show({ message: "All backup history cleared. Nothing on any drive was changed.", action: { label: "Undo", onPress: undo } });
                }}
              />
            </View>
          ) : null}
        </Section>
      ) : null}

      <View className="items-center gap-inline pt-pause">
        <Text className="text-center text-muted-foreground" style={{ fontSize: 15, fontWeight: "700", letterSpacing: 3 }}>
          FLASH KEEP
        </Text>
        <Text className="text-center text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
          Version {Constants.expoConfig?.version ?? "0.0.1"} · {STAGE}
        </Text>
        <Text className="text-center text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
          Free, and paid for by donations. Bug reports and ideas are welcome on Discord.
        </Text>
        <View className="flex-row flex-wrap justify-center">
          {[
            { label: "Discord", url: DISCORD_URL },
            { label: "GitHub", url: GITHUB_URL },
            { label: "Sponsors", url: SPONSORS_URL },
          ].map((link) => (
            <Pressable
              key={link.label}
              accessibilityRole="link"
              accessibilityLabel={`${link.label}, opens in your browser`}
              onPress={() => open(link.url)}
              className="min-h-[44px] min-w-[44px] items-center justify-center px-[14px] active:opacity-60"
            >
              <Text style={{ fontSize: 13, lineHeight: 18, color: c.accent, textDecorationLine: "underline" }}>{link.label}</Text>
            </Pressable>
          ))}
        </View>
        <Text className="text-center text-muted-foreground" style={{ fontSize: 12, lineHeight: 16 }}>
          These open in your browser. The app itself never goes online.
        </Text>
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}
