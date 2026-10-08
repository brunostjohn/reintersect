import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { IconTone } from "@/components/native/Icon";
import { cn, EmojiText, Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { WordFitText } from "@/components/WordFitText";

interface SettingsLeadingProps {
  icon?: LucideIcon;
}

interface SettingsLeadingIconProps extends SettingsLeadingProps {
  tone?: IconTone;
}

const SettingsLeading = ({ icon, tone = "secondary" }: SettingsLeadingIconProps) =>
  icon ? <Icon icon={icon} size={16} tone={tone} /> : null;

export interface SettingsValueOption<Value extends string> {
  value: Value;
  label: string;
  icon?: LucideIcon;
  emoji?: string;
}

export interface SettingsValueRowProps<Value extends string> extends SettingsLeadingProps {
  label: string;
  description?: string;
  value: Value | undefined;
  valueLabel?: string;
  options: ReadonlyArray<SettingsValueOption<Value>>;
  onChange: (value: Value) => void;
  testID?: string;
}

export const SettingsValueRow = <Value extends string>({
  label,
  description,
  value,
  valueLabel,
  options,
  onChange,
  testID,
  icon,
}: SettingsValueRowProps<Value>) => {
  const selected = options.find((option) => option.value === value);

  return (
    <View className="min-h-14 flex-row items-center gap-4 px-4 py-3.5">
      <SettingsLeading icon={icon} />
      <View className="min-w-0 flex-1">
        <Text className="font-medium text-sm">{label}</Text>
        {description ? (
          <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]">
            {description}
          </Text>
        ) : null}
      </View>
      <NativeDropdown
        label={label}
        items={options.map((option) => ({
          icon: option.value === value ? ("check" as const) : undefined,
          label: option.emoji ? `${option.emoji} ${option.label}` : option.label,
          onPress: () => {
            if (option.value !== value) onChange(option.value);
          },
        }))}
      >
        <View
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityValue={{ text: valueLabel ?? selected?.label }}
          className="h-9 max-w-48 flex-row items-center gap-2 rounded-md bg-secondary px-2.5"
        >
          {selected?.icon ? (
            <Icon icon={selected.icon} size={14} tone="secondary" strokeWidth={1.75} />
          ) : null}
          {selected?.emoji ? <EmojiText size={14}>{selected.emoji}</EmojiText> : null}
          <WordFitText
            text={valueLabel ?? selected?.label ?? ""}
            numberOfLines={1}
            hug
            containerClassName="min-w-0 shrink"
            className="font-medium text-[13px] text-secondary-foreground"
          />
          <Icon icon={ChevronDown} size={16} tone="secondary" />
        </View>
      </NativeDropdown>
    </View>
  );
};

export interface SettingsActionRowProps extends SettingsLeadingProps {
  label: string;
  onPress: () => void;
  tone?: "label" | "destructive";
  centered?: boolean;
  disabled?: boolean;
  testID?: string;
}

export const SettingsActionRow = ({
  label,
  onPress,
  tone = "label",
  centered = false,
  disabled = false,
  testID,
  icon,
}: SettingsActionRowProps) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    className={cn(
      "min-h-12 flex-row items-center gap-3 px-4 py-3 active:bg-muted",
      centered && "justify-center",
      disabled && "opacity-40",
    )}
  >
    <SettingsLeading icon={icon} tone={tone} />
    <Text className={cn("font-medium text-sm", tone === "destructive" && "text-destructive")}>
      {label}
    </Text>
  </Pressable>
);

export interface SettingsDetailRowProps extends SettingsLeadingProps {
  label: string;
  subtitle?: string;
  detail?: string;
  trailing?: ReactNode;
  mono?: boolean;
  testID?: string;
}

export const SettingsDetailRow = ({
  label,
  subtitle,
  detail,
  trailing,
  mono = false,
  testID,
  icon,
}: SettingsDetailRowProps) => (
  <View testID={testID} className="min-h-12 flex-row items-center gap-3 px-4 py-3">
    <SettingsLeading icon={icon} />
    <View className="min-w-0 flex-1">
      <Text className={cn("font-medium text-sm", mono && "font-[Menlo]")} numberOfLines={1}>
        {label}
      </Text>
      {subtitle ? (
        <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]" numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
    </View>
    {detail === undefined ? null : (
      <Text className="shrink text-muted-foreground text-sm tabular-nums" numberOfLines={1}>
        {detail}
      </Text>
    )}
    {trailing}
  </View>
);

export interface SettingsMessageRowProps {
  title: string;
  description?: string;
  tone?: "label" | "secondary" | "destructive";
  actionLabel?: string;
  onAction?: () => void;
}

export const SettingsMessageRow = ({
  title,
  description,
  tone = "label",
  actionLabel,
  onAction,
}: SettingsMessageRowProps) => (
  <View className="gap-1 px-4 py-4">
    <Text
      className={cn(
        "font-medium text-sm",
        tone === "destructive" && "text-destructive",
        tone === "secondary" && "text-muted-foreground",
      )}
    >
      {title}
    </Text>
    {description ? (
      <Text className="text-[13px] text-muted-foreground leading-[18px]">{description}</Text>
    ) : null}
    {actionLabel && onAction ? (
      <Pressable
        onPress={onAction}
        accessibilityRole="button"
        className="mt-2 h-9 self-start justify-center rounded-md border border-input px-3 active:bg-muted"
      >
        <Text className="font-medium text-sm">{actionLabel}</Text>
      </Pressable>
    ) : null}
  </View>
);
