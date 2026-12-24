import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Quiet } from "@/components/Quiet";
import { SegmentedControl, Stepper, Toggle } from "@/components/native";
import { DEFAULT_TOAST_SECONDS, TOAST_SECONDS } from "@/lib/toast-hold";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { encryptionAvailable, folderAccessKept, foldersAvailable, importKey, recoveryKey, WrongPlace } from "@/lib/device";
import { plural, when } from "@/lib/format";
import { readable } from "@/lib/layout";
import { behind, chooseDrive, clearExamples, driveOnline, dropPlainRule, removeDrive, runDrive, runSummary, setEncrypt, setHide, setKeep, setToastSeconds, setTrashAuto, setTrashDays, trashDaysOf, useStore } from "@/lib/store";
import { MAX_KEEP, TRASH_CHOICES, keepOf } from "@/lib/sync";
import { symbolProps } from "@/lib/symbols";
import { hairline, space, useThemeColors } from "@/lib/theme";
import { wrongPlace } from "@/lib/words";

function Heading({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="pb-item pt-group text-foreground" style={{ fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.3 }}>
      {children}
    </Text>
  );
}

export default function DrivesScreen() {
  const s = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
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
    try {
      await chooseDrive(replace);
    } catch (e) {
      toast.show({ message: e instanceof WrongPlace ? wrongPlace : "That folder couldn't be opened. Try again." });
    }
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

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ ...readable, paddingHorizontal: space.margin, paddingBottom: insets.bottom + space.group }}
    >
      <Text className="pt-stack text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
        A backup goes to one drive at a time: the one you choose on the first screen. Each drive holds its own full copy and only receives what is new or changed since it was last plugged in.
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
                    {drive.folder && drive.folder !== drive.name ? (
                      <Text numberOfLines={1} ellipsizeMode="middle" className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>{drive.folder}</Text>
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
          <Quiet label={foldersAvailable ? "Add a drive" : "Add a practice drive"} onPress={() => add()} />
          {!foldersAvailable ? (
            <Text className="pt-stack text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
              Real drives can only be chosen on your phone. A practice drive writes nothing.
            </Text>
          ) : null}
        </View>
        {s.example ? (
          <View className="flex-row items-center justify-between pt-inset">
            <Text className="flex-1 text-muted-foreground" style={{ fontSize: 15 }}>These drives are examples</Text>
            <Quiet label="Clear" onPress={clearExamples} />
          </View>
        ) : null}
      </View>

      <Heading>File history</Heading>
      <Stepper
        label="Older versions kept"
        detail={`When a file changes, its earlier version stays on the drive. Choose 0 to ${MAX_KEEP} per file. A lower number takes effect for a file the next time it changes.`}
        value={keepOf(s.keep)}
        min={0}
        max={MAX_KEEP}
        onChange={setKeep}
      />

      <Heading>Trash</Heading>
      <View className="gap-stack">
        <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
          How long a deleted file stays in a drive's trash, counted from the date the drive recorded. Until then it can be put back.
        </Text>
        <SegmentedControl
          options={TRASH_CHOICES.map((n) => ({ label: `${n} days`, value: String(n) }))}
          value={String(trashDaysOf(s))}
          onChange={(v) => setTrashDays(Number(v))}
        />
        <Toggle
          label="Delete automatically"
          detail={
            s.trashAuto
              ? `A backup deletes for good whatever has been in that drive's trash for ${trashDaysOf(s)} days. This can't be undone.`
              : `Nothing is deleted for good until you do it yourself on a drive's Trash screen, after ${trashDaysOf(s)} days.`
          }
          value={!!s.trashAuto}
          onChange={setTrashAuto}
        />
      </View>

      <Heading>Messages</Heading>
      <View className="gap-stack">
        <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>
          How long a message stays at the bottom of the screen. You can always close it with the X or swipe it down.
        </Text>
        <SegmentedControl
          options={TOAST_SECONDS.map((n) => ({ label: n === 0 ? "Stay" : `${n} s`, value: String(n) }))}
          value={String(s.toastSeconds ?? DEFAULT_TOAST_SECONDS)}
          onChange={(v) => setToastSeconds(Number(v))}
        />
        {(s.toastSeconds ?? DEFAULT_TOAST_SECONDS) === 0 ? (
          <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>Messages stay until you close them.</Text>
        ) : null}
      </View>

      <Heading>Encryption</Heading>
      <Toggle
        label="Encrypt backups"
        detail={encryptionAvailable ? "Files on your drives can only be opened with this phone's key." : "Not available in this version of the app yet."}
        value={s.encrypt}
        onChange={(on) => {
          setEncrypt(on);
          if (!on) setKey(null);
        }}
      />
      {s.encrypt ? (
        <View className="gap-stack pt-inset">
          <Text className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>Hide on the drives</Text>
          <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
            Encryption locks what is inside a file. These also keep the rest from anyone holding a drive. They apply to files backed up from now on; files already on a drive stay as they are until they change. Update the app on every phone that uses your drives before switching one on, and keep the computer app up to date too.
          </Text>
          <Toggle
            label="File names"
            detail="Encrypted files sit on the drive under meaningless names in a folder called _data. Only the app, with your key, shows what they are."
            value={!!s.hide?.names}
            onChange={(on) => setHide({ names: on })}
          />
          <Toggle
            label="File sizes"
            detail="Each encrypted copy is filled out to a rounded size, so its size says little. Uses up to 12% more space."
            value={!!s.hide?.sizes}
            onChange={(on) => setHide({ sizes: on })}
          />
          <Toggle
            label="Dates"
            detail="The drive's list of backup and trash dates is encrypted, and older copies of hidden-name files carry no date in their name. The drive itself still shows when each file was written to it."
            value={!!s.hide?.dates}
            onChange={(on) => setHide({ dates: on })}
          />
          {s.hide?.names || s.hide?.sizes || s.hide?.dates ? (
            <Text className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
              The drive's list of what it holds is now encrypted too, and stays encrypted on a drive even if you switch these off later.
            </Text>
          ) : null}
        </View>
      ) : null}
      {s.encrypt ? (
        <View className="pt-inset">
          <Text className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>Left unencrypted</Text>
          <Text className="pt-inline text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
            {(s.plain ?? []).length === 0
              ? "Nothing. To leave a file or folder readable on your drives, tap Select on the first screen, choose it, then “Don't encrypt”."
              : "These are written to your drives readable, so anyone holding the drive can open them. A folder also covers what you add to it later."}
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
      {s.encrypt ? (
        <View className="pt-inset">
          {key ? (
            <View className="rounded-card bg-card p-inset" style={{ borderWidth: hairline, borderColor: c.border }}>
              <Text selectable className="text-foreground" style={{ fontSize: 17, lineHeight: 26, fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontVariant: ["tabular-nums"] }}>
                {key}
              </Text>
            </View>
          ) : (
            <View className="items-start">
              <Quiet label="Show recovery key" onPress={showKey} />
            </View>
          )}
          <Text className="pt-stack text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>
            Write this key down and keep it somewhere safe, away from the drives. Without it, the encrypted copies cannot be opened by anyone. On a new phone, enter it below before adding your drives.
          </Text>
          {entering ? (
            <View className="gap-stack pt-inset">
              <Input
                value={typed}
                onChangeText={setTyped}
                placeholder="Recovery key"
                autoCapitalize="characters"
                autoCorrect={false}
                multiline
                accessibilityLabel="Recovery key"
              />
              <Text style={{ fontSize: 13, lineHeight: 18, color: c.waiting }}>
                This replaces this phone's own key. Copies made with the key it has now can only be opened with that one, so write it down first.
              </Text>
              <View className="flex-row gap-stack">
                <Quiet label="Use this key" onPress={useTyped} />
                <Quiet label="Cancel" onPress={() => { setEntering(false); setTyped(""); }} />
              </View>
            </View>
          ) : (
            <View className="items-start pt-item">
              <Quiet label="Enter a key from another phone" onPress={() => setEntering(true)} />
            </View>
          )}
        </View>
      ) : null}

      {s.log.length > 0 ? (
        <>
          <Heading>Recent backups</Heading>
          {s.log.slice(0, 8).map((run, i) => {
            const to = runDrive(run, s.drives);
            return (
            <View key={run.at}>
              {i > 0 ? line : null}
              <View className="min-h-[52px] justify-center gap-[2px] py-stack">
                <Text className="text-foreground" style={{ fontSize: 17, lineHeight: 22 }}>{when(run.at)}</Text>
                {to ? <Text className="text-foreground" style={{ fontSize: 15, lineHeight: 20, fontWeight: "600" }}>{to.name}</Text> : null}
                {to?.id ? <Text numberOfLines={1} ellipsizeMode="middle" className="text-muted-foreground" style={{ fontSize: 13, lineHeight: 18 }}>{to.id}</Text> : null}
                <Text className="text-muted-foreground" style={{ fontSize: 15, lineHeight: 20 }}>{runSummary(run)}</Text>
              </View>
            </View>
            );
          })}
        </>
      ) : null}

      <Text className="pt-pause text-center text-muted-foreground" style={{ fontSize: 15, fontWeight: "700", letterSpacing: 3 }}>
        FLASH KEEP
      </Text>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}
