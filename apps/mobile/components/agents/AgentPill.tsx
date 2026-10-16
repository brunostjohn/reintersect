import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable } from "react-native";

export type AgentPillTone = "primary" | "destructive" | "outline" | "plain";

export interface AgentPillProps {
  label: string;
  tone?: AgentPillTone;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
}

const PILL_BACKGROUND: Readonly<Record<AgentPillTone, string>> = {
  primary: "bg-primary active:opacity-80",
  destructive: "bg-destructive active:opacity-80",
  outline: "border border-border bg-background active:bg-accent",
  plain: "active:bg-accent",
};

const PILL_TEXT: Readonly<Record<AgentPillTone, string>> = {
  primary: "text-primary-foreground",
  destructive: "text-destructive-foreground",
  outline: "text-foreground",
  plain: "text-foreground",
};

export const AgentPill = ({
  label,
  tone = "plain",
  disabled = false,
  testID,
  onPress,
}: AgentPillProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    className={cn(
      "h-9 justify-center rounded-full px-4",
      PILL_BACKGROUND[tone],
      disabled && "opacity-40",
    )}
  >
    <Text className={cn("font-medium text-[15px]", PILL_TEXT[tone])}>{label}</Text>
  </Pressable>
);
