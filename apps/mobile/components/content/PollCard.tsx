import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { useBlockFrame } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Check, ChevronDown, Settings2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

const DEADLINE = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
  ...CLOCK_HOUR_OPTIONS,
});
const SPACES = / /gu;
const NO_BREAK_SPACE = "\u00A0";

export interface PollOptionResult {
  id: string;
  label: string;
  selected: boolean;
  voters: ReadonlyArray<string>;
}

export interface PollCardProps {
  question: string;
  allowMultiple: boolean;
  closesAt: number | null;
  closed: boolean;
  options: ReadonlyArray<PollOptionResult>;
  respondents: number;
  interactive: boolean;
  error?: string;
  actions?: NativeDropdownItem[];
  onToggle?: (optionId: string) => void;
}

const pollStatus = ({ allowMultiple, closesAt, closed }: PollCardProps) => {
  if (closed) return m.editor_poll_closed();
  const hint = allowMultiple ? m.editor_poll_multiple_hint() : m.editor_poll_selection_hint();
  if (closesAt === null) return hint;
  const deadline = m.editor_poll_closes({ date: DEADLINE.format(closesAt) });
  return `${hint} · ${deadline.replace(SPACES, NO_BREAK_SPACE)}`;
};

interface ChoiceMarkProps {
  allowMultiple: boolean;
  checked: boolean;
}

const ChoiceMark = ({ allowMultiple, checked }: ChoiceMarkProps) => {
  const theme = useTheme();

  return (
    <View
      className={cn(
        "size-4 items-center justify-center border",
        allowMultiple ? "rounded-[4px]" : "rounded-full",
        checked ? "border-foreground bg-foreground" : "border-foreground/35",
      )}
    >
      {checked && allowMultiple ? (
        <Icon icon={Check} size={12} color={theme.background} strokeWidth={3} />
      ) : null}
      {checked && !allowMultiple ? <View className="size-1.5 rounded-full bg-background" /> : null}
    </View>
  );
};

interface PollOptionRowProps {
  option: PollOptionResult;
  allowMultiple: boolean;
  respondents: number;
  won: boolean;
  disabled: boolean;
  onPress: () => void;
}

const PollOptionRow = ({
  option,
  allowMultiple,
  respondents,
  won,
  disabled,
  onPress,
}: PollOptionRowProps) => {
  const share = respondents > 0 ? option.voters.length / respondents : 0;
  const strong = option.selected || won;

  return (
    <Pressable
      className={cn(
        "min-h-11 justify-center overflow-hidden rounded-lg bg-foreground/[0.04] px-3 py-2 active:bg-foreground/[0.07]",
        option.selected && "border border-foreground/20",
      )}
      disabled={disabled}
      onPress={guardMenuPress(onPress)}
      accessibilityRole={allowMultiple ? "checkbox" : "radio"}
      accessibilityState={{ checked: option.selected, disabled }}
      accessibilityLabel={option.label}
      accessibilityValue={{ text: m.editor_poll_votes({ count: option.voters.length }) }}
    >
      <View className="absolute inset-0" pointerEvents="none">
        <View
          className={cn("h-full", strong ? "bg-foreground/[0.1]" : "bg-foreground/[0.06]")}
          style={{ width: `${share * 100}%` }}
        />
      </View>
      <View className="flex-row items-center gap-3">
        <ChoiceMark allowMultiple={allowMultiple} checked={option.selected} />
        <Text className={cn("min-w-0 flex-1 text-sm", won && "font-medium")}>{option.label}</Text>
        <Text
          className={cn(
            "text-[13px] tabular-nums",
            strong ? "text-foreground/85" : "text-muted-foreground",
          )}
        >
          {m.editor_poll_votes({ count: option.voters.length })}
        </Text>
      </View>
    </Pressable>
  );
};

const PollResponses = ({ options }: { options: ReadonlyArray<PollOptionResult> }) => {
  const frame = useBlockFrame();

  return (
    <View className={cn("gap-2 border-t px-4 py-3", frame.rule)}>
      {options
        .filter((option) => option.voters.length > 0)
        .map((option) => (
          <View key={option.id} className="gap-0.5">
            <Text className="text-[13px] text-muted-foreground">{option.label}</Text>
            <Text className="text-[13px] text-foreground/85">{option.voters.join(", ")}</Text>
          </View>
        ))}
    </View>
  );
};

export const PollCard = (props: PollCardProps) => {
  const {
    question,
    allowMultiple,
    closed,
    options,
    respondents,
    interactive,
    error,
    actions,
    onToggle,
  } = props;
  const frame = useBlockFrame();
  const [showResponses, setShowResponses] = useState(false);
  const leading = Math.max(0, ...options.map((option) => option.voters.length));

  return (
    <View className={cn("my-3 overflow-hidden rounded-xl border", frame.edge, frame.fill)}>
      <View className="px-4 pt-3.5 pb-3">
        <Text className="font-medium text-[15px] leading-[20px]">
          {question || m.editor_poll_question_placeholder()}
        </Text>
        <Text
          className={cn(
            "mt-1 text-[13px] tabular-nums",
            closed ? "font-medium text-foreground/85" : "text-muted-foreground",
          )}
        >
          {pollStatus(props)}
        </Text>
      </View>
      <View className="gap-1.5 px-4 pb-4">
        {options.map((option) => (
          <PollOptionRow
            key={option.id}
            option={option}
            allowMultiple={allowMultiple}
            respondents={respondents}
            won={closed && option.voters.length > 0 && option.voters.length === leading}
            disabled={!interactive || closed}
            onPress={() => onToggle?.(option.id)}
          />
        ))}
      </View>
      <View className={cn("min-h-10 flex-row items-center gap-1 border-t px-2.5 py-1", frame.rule)}>
        <Text className="px-1.5 text-[13px] text-muted-foreground tabular-nums">
          {m.editor_poll_respondents({ count: respondents })}
        </Text>
        {respondents > 0 ? (
          <Pressable
            className={cn(
              "min-h-10 flex-row items-center gap-1 rounded-md px-1.5 active:bg-foreground/[0.06]",
              showResponses && "bg-foreground/[0.06]",
            )}
            accessibilityRole="button"
            accessibilityState={{ expanded: showResponses }}
            onPress={guardMenuPress(() => setShowResponses((shown) => !shown))}
          >
            <Text
              className={cn(
                "text-[13px]",
                showResponses ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {m.editor_poll_voters()}
            </Text>
            <View style={showResponses ? { transform: [{ rotate: "180deg" }] } : undefined}>
              <Icon icon={ChevronDown} size={14} />
            </View>
          </Pressable>
        ) : null}
        {actions && actions.length > 0 ? (
          <View className="ml-auto">
            <NativeDropdown items={actions} label={m.editor_poll_settings()}>
              <View
                className="size-10 items-center justify-center rounded-md"
                accessibilityRole="button"
                accessibilityLabel={m.editor_poll_settings()}
              >
                <Icon icon={Settings2} size={16} />
              </View>
            </NativeDropdown>
          </View>
        ) : null}
      </View>
      {showResponses && respondents > 0 ? <PollResponses options={options} /> : null}
      {error ? (
        <Text className={cn("border-t px-4 py-2 text-[13px] text-destructive", frame.rule)}>
          {error}
        </Text>
      ) : null}
    </View>
  );
};
