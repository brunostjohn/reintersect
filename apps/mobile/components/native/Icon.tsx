import type { LucideIcon } from "lucide-react-native";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { useTheme } from "@/hooks/useTheme";
import { RasterGlyph } from "./RasterGlyph";

export type IconTone = "label" | "secondary" | "tertiary" | "tint" | "destructive" | "onTint";

const RASTER_STROKE_WIDTH = 2;

export interface IconProps {
  icon: LucideIcon;
  size?: number;
  tone?: IconTone;
  color?: string;
  strokeWidth?: number;
  raster?: NativeIconName;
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
  raster,
}: IconProps) => {
  const toneColor = useIconColor(tone);

  if (raster !== undefined && strokeWidth === RASTER_STROKE_WIDTH) {
    return <RasterGlyph name={raster} glyph={Glyph} size={size} color={color ?? toneColor} />;
  }

  return <Glyph size={size} color={color ?? toneColor} strokeWidth={strokeWidth} />;
};
