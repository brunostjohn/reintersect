import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ArrowRight, PencilLine } from "lucide-react-native";
import { Pressable, TextInput, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";

const DISC =
  "size-8 shrink-0 items-center justify-center rounded-full border border-foreground/15 bg-foreground/[0.06]";
const ROW = "flex-row items-center gap-3 rounded-2xl px-2";

export interface AgentReplyRowProps {
  position: number;
  reply: string;
  subtitle?: string;
  recommended: boolean;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}

export const AgentReplyRow = ({
  position,
  reply,
  subtitle,
  recommended,
  selected,
  disabled,
  onPress,
}: AgentReplyRowProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled, selected }}
    disabled={disabled}
    onPress={onPress}
    className={cn(ROW, "py-2 active:bg-foreground/[0.06]", selected && "bg-foreground/[0.06]")}
  >
    <View className={DISC}>
      <Text className="text-[15px] text-muted-foreground tabular-nums">{position}</Text>
    </View>
    <View className="min-w-0 flex-1 gap-0.5">
      <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
        <Text className="font-medium text-[16px] leading-[22px]">{reply}</Text>
        {recommended ? (
          <View className="rounded-full border border-foreground/10 bg-foreground/[0.08] px-2 py-0.5">
            <Text className="font-medium text-[12px] text-muted-foreground leading-[14px]">
              {m.agents_multi_choice_recommended()}
            </Text>
          </View>
        ) : null}
      </View>
      {subtitle ? (
        <Text className="text-[15px] text-muted-foreground leading-[20px]">{subtitle}</Text>
      ) : null}
    </View>
    <View className="mr-1" style={{ opacity: selected ? 1 : 0 }}>
      <Icon icon={ArrowRight} size={16} tone="secondary" />
    </View>
  </Pressable>
);

export interface AgentFreeTextRowProps {
  draft: string;
  pillLabel: string;
  skipping: boolean;
  highlighted: boolean;
  disabled: boolean;
  onDraftChange: (value: string) => void;
  onCommit: () => void;
}

export const AgentFreeTextRow = ({
  draft,
  pillLabel,
  skipping,
  highlighted,
  disabled,
  onDraftChange,
  onCommit,
}: AgentFreeTextRowProps) => {
  const theme = useTheme();

  return (
    <View className={cn(ROW, "py-1.5", highlighted && "bg-foreground/[0.06]")}>
      <View className={DISC}>
        <Icon icon={PencilLine} size={16} tone="secondary" />
      </View>
      <TextInput
        value={draft}
        onChangeText={onDraftChange}
        editable={!disabled}
        placeholder={m.agents_multi_choice_free_text_placeholder()}
        accessibilityLabel={m.agents_multi_choice_free_text_placeholder()}
        placeholderTextColor={theme.mutedForeground}
        selectionColor={theme.foreground}
        returnKeyType="done"
        onSubmitEditing={() => {
          if (draft.trim()) onCommit();
        }}
        className="h-9 min-w-0 flex-1 py-0 font-sans text-[16px] text-foreground"
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onCommit}
        className={cn(
          "h-8 shrink-0 justify-center rounded-full px-3.5",
          skipping ? "border border-foreground/15 bg-foreground/[0.08]" : "bg-primary",
        )}
      >
        <Text
          className={cn(
            "font-medium text-[15px]",
            skipping ? "text-foreground" : "text-primary-foreground",
          )}
        >
          {pillLabel}
        </Text>
      </Pressable>
    </View>
  );
};
