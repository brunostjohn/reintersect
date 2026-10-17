import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { ActivityIndicator, Pressable } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";

export type SettingsButtonVariant = "default" | "outline" | "secondary" | "destructive";

export interface SettingsButtonProps {
  label: string;
  onPress: () => void;
  variant?: SettingsButtonVariant;
  size?: "default" | "sm";
  icon?: LucideIcon;
  leading?: ReactNode;
  disabled?: boolean;
  pending?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  className?: string;
}

const CONTAINER: Record<SettingsButtonVariant, string> = {
  default: "bg-brand-600 dark:bg-brand-500",
  destructive: "bg-destructive",
  outline: "border border-input",
  secondary: "bg-secondary",
};

const LABEL: Record<SettingsButtonVariant, string> = {
  default: "text-white",
  destructive: "text-white",
  outline: "text-foreground",
  secondary: "text-secondary-foreground",
};

export const SettingsButton = ({
  label,
  onPress,
  variant = "outline",
  size = "default",
  icon,
  leading,
  disabled = false,
  pending = false,
  testID,
  accessibilityLabel,
  className,
}: SettingsButtonProps) => {
  const theme = useTheme();
  const filled = variant === "default" || variant === "destructive";
  const glyph =
    leading ??
    (icon ? (
      <Icon icon={icon} size={16} tone="label" color={filled ? theme.brandForeground : undefined} />
    ) : null);

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled || pending}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ busy: pending, disabled: disabled || pending }}
      className={cn(
        "flex-row items-center justify-center gap-2 rounded-md active:opacity-70",
        size === "sm" ? "h-8 px-3" : "h-10 px-4",
        CONTAINER[variant],
        (disabled || pending) && "opacity-40",
        className,
      )}
    >
      {pending ? (
        <ActivityIndicator size="small" color={filled ? theme.brandForeground : undefined} />
      ) : (
        glyph
      )}
      <Text
        className={cn("font-medium", size === "sm" ? "text-[13px]" : "text-sm", LABEL[variant])}
      >
        {label}
      </Text>
    </Pressable>
  );
};
