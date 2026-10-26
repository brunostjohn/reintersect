import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable } from "react-native";

export type ChatRowButtonVariant = "outline" | "primary" | "brand" | "ghost";

const SURFACE_CLASS: Record<ChatRowButtonVariant, string> = {
  outline: "border border-border bg-background active:bg-muted",
  primary: "bg-primary active:opacity-80",
  brand: "bg-brand-600 active:bg-brand-700",
  ghost: "active:bg-muted",
};

const LABEL_CLASS: Record<ChatRowButtonVariant, string> = {
  outline: "text-foreground",
  primary: "text-primary-foreground",
  brand: "text-white",
  ghost: "text-muted-foreground",
};

export interface ChatRowButtonProps {
  label: string;
  onPress: () => void;
  variant?: ChatRowButtonVariant;
  disabled?: boolean;
  testID?: string;
}

export const ChatRowButton = ({
  label,
  onPress,
  variant = "outline",
  disabled = false,
  testID,
}: ChatRowButtonProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    hitSlop={6}
    onPress={onPress}
    className={cn(
      "h-7 shrink-0 justify-center rounded-md px-3",
      SURFACE_CLASS[variant],
      disabled && "opacity-50",
    )}
  >
    <Text className={cn("font-medium font-sans text-sm leading-5", LABEL_CLASS[variant])}>
      {label}
    </Text>
  </Pressable>
);
