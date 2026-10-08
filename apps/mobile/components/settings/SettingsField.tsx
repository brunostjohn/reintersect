import type { ReactNode } from "react";
import type { TextInputProps } from "react-native";
import { cn, Input, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { useTheme } from "@/hooks/useTheme";

export interface SettingsFieldProps extends TextInputProps {
  label: string;
  description?: string;
  error?: string;
  trailing?: ReactNode;
  containerClassName?: string;
}

const SettingsFieldNote = ({
  description,
  error,
}: Pick<SettingsFieldProps, "description" | "error">) => {
  if (error) return <Text className="text-destructive text-sm">{error}</Text>;
  if (description) return <Text className="text-muted-foreground text-sm">{description}</Text>;
  return null;
};

export const SettingsField = ({
  label,
  description,
  error,
  trailing,
  containerClassName,
  className,
  ...props
}: SettingsFieldProps) => {
  const theme = useTheme();

  return (
    <View className={cn("mx-4 mt-6 gap-2", containerClassName)}>
      <Text className="font-medium text-sm">{label}</Text>
      <View className="flex-row items-center gap-2">
        <Input
          accessibilityLabel={label}
          selectionColor={theme.foreground}
          placeholderTextColor={theme.mutedForeground}
          className={cn("flex-1", props.multiline && "h-auto min-h-24 py-2.5", className)}
          {...props}
        />
        {trailing}
      </View>
      <SettingsFieldNote description={description} error={error} />
    </View>
  );
};
