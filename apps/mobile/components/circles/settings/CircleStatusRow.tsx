import type { CircleStatusSource } from "@/components/circles/settings/statusSet";
import { m } from "@reintersect/copy/messages";
import { CONVERSATION_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Option } from "effect";
import { Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { StatusIconButton } from "@/components/circles/settings/StatusIconPickerSheet";
import { committedLabel } from "@/components/circles/settings/statusSet";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";

export interface CircleStatusRowProps {
  status: CircleStatusSource;
  canRemove: boolean;
  onRename: (label: string) => void;
  onPickIcon: () => void;
  onRemove: () => void;
}

export const CircleStatusRow = ({
  status,
  canRemove,
  onRename,
  onPickIcon,
  onRemove,
}: CircleStatusRowProps) => {
  const theme = useTheme();
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;

    const next = committedLabel({ draft, current: status.label });

    setDraft(null);
    if (Option.isSome(next)) onRename(next.value);
  };

  return (
    <View className="h-10 flex-row items-center gap-2" testID={`circleStatus-${status.id}`}>
      <StatusIconButton
        phase={status.phase}
        icon={status.icon}
        label={status.label}
        onPress={onPickIcon}
      />
      <TextInput
        value={draft ?? status.label}
        maxLength={CONVERSATION_TITLE_MAX_LENGTH}
        accessibilityLabel={m.circle_chat_settings_status_name()}
        returnKeyType="done"
        autoCorrect={false}
        spellCheck={false}
        selectionColor={theme.foreground}
        onChangeText={setDraft}
        onEndEditing={commit}
        className="h-9 min-w-0 flex-1 rounded-md px-2 py-0 font-sans text-[15px] text-foreground"
        style={{ textAlignVertical: "center" }}
      />
      {canRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.circle_chat_settings_status_remove({ label: status.label })}
          hitSlop={4}
          onPress={onRemove}
          className="size-8 shrink-0 items-center justify-center rounded-md active:bg-muted"
        >
          <Icon icon={Trash2} size={14} tone="secondary" />
        </Pressable>
      ) : null}
    </View>
  );
};
