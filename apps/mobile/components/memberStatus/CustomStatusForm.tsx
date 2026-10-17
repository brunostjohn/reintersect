import type { ActiveCustomStatus } from "@reintersect/effect/schema";
import type { CustomStatusPreset } from "./types";
import { m } from "@reintersect/copy/messages";
import { CUSTOM_STATUS_TEXT_MAX } from "@reintersect/effect/schema";
import { cn, Text } from "@reintersect/ui-react-native";
import { SmilePlus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { Icon } from "@/components/native/Icon";
import { SheetHeader } from "@/components/native/SheetHeader";
import { TextField } from "@/components/native/TextField";
import { StatusGlyph } from "@/components/profileCard/StatusGlyph";
import { haptics } from "@/lib/haptics";
import { DEFAULT_STATUS_EMOJI } from "@/lib/presence/memberStatus";
import { ClearAfterField } from "./ClearAfterField";
import { StatusPresetList } from "./StatusPresetList";
import { clearAfterTiming, initialClearAfter, TYPED_UNTIL } from "./statusTiming";
import { useStatusMutations } from "./useStatusMutations";

const GLASS_FIELD = "border-foreground/10 bg-foreground/5";
const EMOJI_SIZE = 20;

export interface CustomStatusFormProps {
  readonly status: ActiveCustomStatus | null;
  readonly timeZone: string;
  readonly onClose: () => void;
}

export const CustomStatusForm = ({ status, timeZone, onClose }: CustomStatusFormProps) => {
  const { pickEmoji } = useEmojiPicker();
  const mutations = useStatusMutations();
  const [initial] = useState(status);
  const [emoji, setEmoji] = useState(initial?.emoji ?? null);
  const [text, setText] = useState(initial?.text ?? "");
  const [clearAfter, setClearAfter] = useState(() => initialClearAfter(initial));
  const [typedUntil, setTypedUntil] = useState<number | null>(null);

  const keptUntil = initial?.until ?? null;
  const trimmedText = text.trim();
  const draftEmpty = emoji === null && trimmedText === "";

  const applyPreset = (preset: CustomStatusPreset) => {
    haptics.select();
    setEmoji(preset.emoji);
    setText(preset.text);
    setClearAfter(preset.duration);
  };

  const chooseTypedUntil = (until: number) => {
    setTypedUntil(until);
    setClearAfter(TYPED_UNTIL);
  };

  const save = () => {
    if (draftEmpty) return;

    mutations.setCustomStatus({
      emoji: emoji ?? DEFAULT_STATUS_EMOJI,
      text: trimmedText === "" ? null : trimmedText,
      ...clearAfterTiming({ clearAfter, keptUntil, typedUntil, now: Date.now(), timeZone }),
    });
    onClose();
  };

  const clear = () => {
    mutations.clearCustomStatus();
    onClose();
  };

  return (
    <>
      <SheetHeader
        title={m.member_status_dialog_title()}
        cancel={{
          label: m.common_actions_cancel(),
          onPress: onClose,
          testID: "customStatusCancel",
        }}
        confirm={{
          label: m.common_actions_save(),
          onPress: save,
          disabled: draftEmpty,
          testID: "customStatusSave",
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        alwaysBounceVertical={false}
        contentContainerClassName="gap-5 px-4 pt-1 pb-6"
      >
        <Text className="text-center text-muted-foreground text-sm">
          {m.member_status_dialog_description()}
        </Text>
        <View className="flex-row items-center gap-2">
          <Pressable
            testID="customStatusEmoji"
            accessibilityRole="button"
            accessibilityLabel={m.member_status_choose_emoji()}
            onPress={() => pickEmoji(setEmoji, { customEmoji: "status" })}
            className={cn(
              "size-11 shrink-0 items-center justify-center rounded-md border active:bg-muted",
              GLASS_FIELD,
            )}
            style={{ borderCurve: "continuous" }}
          >
            {emoji === null ? (
              <Icon icon={SmilePlus} size={18} tone="secondary" />
            ) : (
              <StatusGlyph emoji={emoji} size={EMOJI_SIZE} />
            )}
          </Pressable>
          <TextField
            testID="customStatusText"
            containerClassName={cn("min-w-0 flex-1", GLASS_FIELD)}
            value={text}
            onChangeText={setText}
            maxLength={CUSTOM_STATUS_TEXT_MAX}
            placeholder={m.member_status_text_placeholder()}
            accessibilityLabel={m.member_status_text_label()}
            autoComplete="off"
            returnKeyType="done"
            enterKeyHint="done"
            onSubmitEditing={save}
            trailing={
              <Text
                importantForAccessibility="no"
                className={cn(
                  "text-[11px] tabular-nums",
                  text.length >= CUSTOM_STATUS_TEXT_MAX
                    ? "text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {m.member_status_counter({ count: text.length, max: CUSTOM_STATUS_TEXT_MAX })}
              </Text>
            }
          />
        </View>
        {draftEmpty ? <StatusPresetList onApply={applyPreset} /> : null}
        <ClearAfterField
          clearAfter={clearAfter}
          keptUntil={keptUntil}
          typedUntil={typedUntil}
          onChoose={setClearAfter}
          onTyped={chooseTypedUntil}
        />
        {initial === null ? null : (
          <Pressable
            testID="customStatusClear"
            accessibilityRole="button"
            onPress={clear}
            className="min-h-11 items-center justify-center rounded-md active:bg-muted/50"
          >
            <Text className="font-medium text-muted-foreground text-sm">
              {m.member_status_clear()}
            </Text>
          </Pressable>
        )}
      </ScrollView>
    </>
  );
};
