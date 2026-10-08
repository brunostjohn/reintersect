import { Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";

export interface CustomEmojiInlineFieldProps {
  initialValue: string;
  accessibilityLabel: string;
  placeholder?: string;
  maxLength?: number;
  shortcode?: boolean;
  issueFor?: (value: string) => string | null;
  onSave: (value: string) => void;
  onCancel: () => void;
}

export const CustomEmojiInlineField = ({
  initialValue,
  accessibilityLabel,
  placeholder,
  maxLength,
  shortcode = false,
  issueFor,
  onSave,
  onCancel,
}: CustomEmojiInlineFieldProps) => {
  const theme = useTheme();
  const [value, setValue] = useState(initialValue);
  const issue = value.trim().length > 0 ? (issueFor?.(value) ?? null) : null;

  return (
    <View>
      <View className="flex-row items-center">
        {shortcode ? <Text className="text-base text-muted-foreground">:</Text> : null}
        <TextInput
          autoFocus
          value={value}
          onChangeText={setValue}
          placeholder={placeholder}
          placeholderTextColor={theme.mutedForeground}
          selectionColor={theme.foreground}
          accessibilityLabel={accessibilityLabel}
          maxLength={maxLength}
          autoCapitalize={shortcode ? "none" : "sentences"}
          autoCorrect={!shortcode}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={() => {
            if (issue !== null) return;
            onSave(value);
          }}
          onBlur={onCancel}
          className="h-9 min-w-0 flex-1 font-sans text-base text-foreground"
        />
        {shortcode ? <Text className="text-base text-muted-foreground">:</Text> : null}
      </View>
      {issue === null ? null : (
        <Text accessibilityRole="alert" className="pb-1 text-[13px] text-destructive">
          {issue}
        </Text>
      )}
    </View>
  );
};
