import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { TextInputProps } from "react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Check, Search } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, Switch, TextInput, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";

export const GroupedSeparator = ({ inset = 0 }: { inset?: number }) => (
  <View
    pointerEvents="none"
    className="absolute right-0 bottom-0 h-px bg-border"
    style={{ left: inset }}
  />
);

export interface GroupedTextFieldProps extends TextInputProps {
  label?: string;
  separator?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
}

export const GroupedTextField = ({
  label,
  separator = false,
  leading,
  trailing,
  className,
  ...props
}: GroupedTextFieldProps) => {
  const theme = useTheme();

  return (
    <View className="min-h-11 flex-row items-center gap-2 px-3">
      {label === undefined ? null : <Text className="w-28 font-medium text-sm">{label}</Text>}
      {leading}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.mutedForeground}
        selectionColor={theme.foreground}
        className={cn(
          "h-11 min-w-0 flex-1 py-0 font-sans text-[16px] text-foreground",
          label !== undefined && "text-right",
          props.editable === false && "text-muted-foreground",
          className,
        )}
        {...props}
      />
      {trailing}
      {separator ? <GroupedSeparator /> : null}
    </View>
  );
};

export interface GroupedSwitchRowProps {
  label: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  separator?: boolean;
  testID?: string;
}

interface PendingToggle {
  from: boolean;
  next: boolean;
}

const PENDING_TOGGLE_MS = 8000;

export const GroupedSwitchRow = ({
  label,
  subtitle,
  value,
  onValueChange,
  disabled = false,
  separator = false,
  testID,
}: GroupedSwitchRowProps) => {
  const theme = useTheme();
  const [toggle, setToggle] = useState<PendingToggle | null>(null);
  const shown = toggle !== null && toggle.from === value ? toggle.next : value;

  useEffect(() => {
    if (toggle === null) return undefined;
    const timer = setTimeout(() => setToggle(null), PENDING_TOGGLE_MS);
    return () => clearTimeout(timer);
  }, [toggle]);

  return (
    <View className="min-h-14 flex-row items-center gap-4 px-4 py-3.5">
      <View className="min-w-0 flex-1">
        <Text className="font-medium text-sm">{label}</Text>
        {subtitle === undefined ? null : (
          <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]">{subtitle}</Text>
        )}
      </View>
      <Switch
        testID={testID}
        value={shown}
        disabled={disabled}
        accessibilityLabel={label}
        style={{ alignSelf: "center", opacity: disabled ? 0.4 : 1 }}
        trackColor={{ true: theme.primary }}
        thumbColor={shown ? theme.primaryForeground : undefined}
        onValueChange={(next) => {
          setToggle({ from: value, next });
          onValueChange(next);
        }}
      />
      {separator ? <GroupedSeparator /> : null}
    </View>
  );
};

export interface GroupedCheckRowProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  separator?: boolean;
  testID?: string;
}

export const GroupedCheckRow = ({
  title,
  subtitle,
  icon,
  selected,
  onPress,
  disabled = false,
  separator = false,
  testID,
}: GroupedCheckRowProps) => (
  <Pressable
    testID={testID}
    disabled={disabled}
    onPress={() => {
      if (selected) return;
      haptics.select();
      onPress();
    }}
    accessibilityRole="button"
    accessibilityLabel={title}
    accessibilityHint={subtitle}
    accessibilityState={{ disabled, selected }}
    className="min-h-14 flex-row items-center gap-3 px-4 py-3.5 active:bg-muted"
  >
    {icon === undefined ? null : <Icon icon={icon} size={16} tone="secondary" />}
    <View className="min-w-0 flex-1">
      <Text className={cn("font-medium text-sm", disabled && "text-muted-foreground")}>
        {title}
      </Text>
      {subtitle === undefined ? null : (
        <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]">{subtitle}</Text>
      )}
    </View>
    {selected ? <Icon icon={Check} size={16} tone="label" /> : null}
    {separator ? <GroupedSeparator /> : null}
  </Pressable>
);

export interface GroupedSearchFieldProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  testID?: string;
}

export const GroupedSearchField = ({
  value,
  onChangeText,
  placeholder,
  testID,
}: GroupedSearchFieldProps) => {
  const theme = useTheme();

  return (
    <View className="mx-4 mt-4 h-11 flex-row items-center gap-2 rounded-md border border-input px-3">
      <Icon icon={Search} size={16} tone="secondary" />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.mutedForeground}
        selectionColor={theme.foreground}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        accessibilityRole="search"
        className="h-11 min-w-0 flex-1 py-0 font-sans text-[16px] text-foreground"
      />
    </View>
  );
};

export const GroupedMessage = ({ children }: { children: string }) => (
  <Text className="mx-4 mt-6 text-[13px] text-muted-foreground leading-[18px]">{children}</Text>
);
