import type { PresenceChoice } from "@/lib/presence/types";
import type { ThemeScheme } from "@/lib/theme";
import Svg, { Circle, Path } from "react-native-svg";
import { useResolvedScheme } from "@/hooks/useTheme";
import { THEME } from "@/lib/theme";

const GREEN_500 = "#22c55e";
const AMBER_500 = "#f59e0b";
const AMBER_400 = "#fbbf24";
const RED_500 = "#ef4444";

const PRESENCE_TONES = {
  light: {
    online: GREEN_500,
    idle: AMBER_500,
    dnd: RED_500,
    invisible: THEME.light.mutedForeground,
  },
  dark: {
    online: GREEN_500,
    idle: AMBER_400,
    dnd: RED_500,
    invisible: THEME.dark.mutedForeground,
  },
} satisfies Record<ThemeScheme, Record<PresenceChoice, string>>;

const GLYPH_PATHS = {
  idle: "M5.3 0.01A5 5 0 1 1 0.01 5.3A3.75 3.75 0 0 0 5.3 0.01Z",
  dnd: "M5 0a5 5 0 1 0 0 10A5 5 0 1 0 5 0ZM3.25 3.75h3.5a1.25 1.25 0 0 1 0 2.5h-3.5a1.25 1.25 0 0 1 0-2.5Z",
  invisible:
    "M5 0a5 5 0 1 0 0 10A5 5 0 1 0 5 0Zm0 2.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 1 0 0-5.5Z",
} satisfies Record<Exclude<PresenceChoice, "online">, string>;

export interface PresenceGlyphProps {
  presence: PresenceChoice;
  size: number;
}

export const PresenceGlyph = ({ presence, size }: PresenceGlyphProps) => {
  const scheme = useResolvedScheme();
  const color = PRESENCE_TONES[scheme][presence];

  return (
    <Svg width={size} height={size} viewBox="0 0 10 10">
      {presence === "online" ? (
        <Circle cx={5} cy={5} r={5} fill={color} />
      ) : (
        <Path d={GLYPH_PATHS[presence]} fill={color} fillRule="evenodd" />
      )}
    </Svg>
  );
};
