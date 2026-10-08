import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "@/hooks/useTheme";

export type IconTone = "label" | "secondary" | "tertiary" | "tint" | "destructive" | "onTint";

export interface IconProps {
  icon: LucideIcon;
  size?: number;
  tone?: IconTone;
  color?: string;
  strokeWidth?: number;
}

export const useIconColor = (tone: IconTone) => {
  const theme = useTheme();
  const colors: Record<IconTone, string> = {
    destructive: theme.destructive,
    label: theme.foreground,
    onTint: theme.primaryForeground,
    secondary: theme.mutedForeground,
    tertiary: theme.tertiary,
    tint: theme.primary,
  };
  return colors[tone];
};

export const Icon = ({
  icon: Glyph,
  size = 18,
  tone = "secondary",
  color,
  strokeWidth = 2,
}: IconProps) => {
  const toneColor = useIconColor(tone);

  return <Glyph size={size} color={color ?? toneColor} strokeWidth={strokeWidth} />;
};
