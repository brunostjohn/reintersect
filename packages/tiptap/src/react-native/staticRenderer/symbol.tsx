import type { LucideIcon } from "lucide-react-native";
import { THEME } from "@reintersect/ui-react-native/theme";
import { useColorScheme } from "nativewind";

export type ContentIconTone = "label" | "secondary" | "tertiary" | "destructive";

const TONE_TOKENS = {
  label: "foreground",
  secondary: "mutedForeground",
  tertiary: "tertiary",
  destructive: "destructive",
} as const;

export interface ContentIconProps {
  icon: LucideIcon;
  size?: number;
  tone?: ContentIconTone;
  strokeWidth?: number;
  filled?: boolean;
}

export const ContentIcon = ({
  icon: Glyph,
  size = 18,
  tone = "secondary",
  strokeWidth = 2,
  filled = false,
}: ContentIconProps) => {
  const { colorScheme } = useColorScheme();
  const color = THEME[colorScheme ?? "light"][TONE_TOKENS[tone]];

  return (
    <Glyph size={size} color={color} fill={filled ? color : "none"} strokeWidth={strokeWidth} />
  );
};
