import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
import type { StatusIconPickRequest } from "@/components/circles/settings/StatusIconPickerSheet";
import type { NewCircleStatus } from "@/components/circles/settings/statusSet";
import { m } from "@reintersect/copy/messages";
import { LOOP_PHASES } from "@reintersect/effect/schema";
import { cn, Text } from "@reintersect/ui-react-native";
import { CONVERSATION_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { CircleStatusGlyph } from "@/components/circles/settings/CircleStatusGlyph";
import { StatusIconButton } from "@/components/circles/settings/StatusIconPickerSheet";
import { checkNewStatus, NewStatusCheck } from "@/components/circles/settings/statusSet";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { useTheme } from "@/hooks/useTheme";

export interface NewStatusEditorProps {
  phase: ConversationPhase;
  takenLabels: ReadonlyArray<string>;
  onPickIcon: (request: StatusIconPickRequest) => void;
  onCreate: (status: NewCircleStatus) => void;
  onCancel: () => void;
}

export const NewStatusEditor = ({
  phase: initialPhase,
  takenLabels,
  onPickIcon,
  onCreate,
  onCancel,
}: NewStatusEditorProps) => {
  const theme = useTheme();
  const [draft, setDraft] = useState("");
  const [phase, setPhase] = useState(initialPhase);
  const [icon, setIcon] = useState<CircleStatusIcon | null>(null);
  const check = checkNewStatus({ draft, takenLabels });
  const readyLabel = NewStatusCheck.$is("Ready")(check) ? check.label : null;
  const problem = NewStatusCheck.$is("Taken")(check)
    ? m.circle_chat_settings_status_new_taken({ label: check.label })
    : null;

  const save = () => {
    if (readyLabel !== null) onCreate({ phase, label: readyLabel, icon });
  };

  return (
    <View accessibilityLabel={m.circle_chat_settings_status_new()} className="pt-0.5 pb-1.5">
      <View className="h-10 flex-row items-center gap-2">
        <StatusIconButton
          phase={phase}
          icon={icon}
          label={readyLabel ?? m.circle_chat_settings_status_new()}
          onPress={() => onPickIcon({ phase, icon, onSelect: setIcon })}
        />
        <TextInput
          autoFocus
          value={draft}
          maxLength={CONVERSATION_TITLE_MAX_LENGTH}
          accessibilityLabel={m.circle_chat_settings_status_new_name()}
          placeholder={m.circle_chat_settings_status_name()}
          placeholderTextColor={theme.mutedForeground}
          selectionColor={theme.foreground}
          autoComplete="off"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="done"
          onChangeText={setDraft}
          onSubmitEditing={save}
          className={cn(
            "h-9 min-w-0 flex-1 rounded-md border bg-background px-2 py-0 font-sans text-[16px] text-foreground",
            problem === null ? "border-input" : "border-destructive/60",
          )}
          style={{ textAlignVertical: "center" }}
        />
      </View>
      <Text
        accessibilityLiveRegion="polite"
        numberOfLines={1}
        className="min-h-4 pl-9 text-destructive text-xs leading-4"
      >
        {problem ?? ""}
      </Text>
      <View className="flex-row items-center gap-2 pt-1 pl-9">
        <NativeDropdown
          label={m.circle_chat_settings_status_new_step()}
          items={LOOP_PHASES.map((option) => ({
            label: phaseLabel(option),
            checked: option === phase,
            onPress: () => setPhase(option),
          }))}
        >
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={m.circle_chat_settings_status_new_step()}
            accessibilityValue={{ text: phaseLabel(phase) }}
            className="h-8 flex-row items-center gap-1.5 rounded-md border border-input px-2.5"
          >
            <CircleStatusGlyph phase={phase} icon={null} size={14} />
            <Text className="text-[13px] text-foreground">{phaseLabel(phase)}</Text>
            <Icon icon={ChevronDown} size={12} tone="secondary" />
          </View>
        </NativeDropdown>
        <View className="ml-auto flex-row items-center gap-1">
          <Pressable
            accessibilityRole="button"
            onPress={onCancel}
            className="h-8 justify-center rounded-md px-3 active:bg-muted"
          >
            <Text className="text-[13px] text-foreground">{m.common_actions_cancel()}</Text>
          </Pressable>
          <SettingsButton
            label={m.common_actions_save()}
            variant="secondary"
            size="sm"
            disabled={readyLabel === null}
            onPress={save}
          />
        </View>
      </View>
    </View>
  );
};
