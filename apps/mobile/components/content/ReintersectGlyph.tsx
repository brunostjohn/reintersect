import Svg, { Circle } from "react-native-svg";
import { useTheme } from "@/hooks/useTheme";

const MARK_VIEW_BOX = "0 0 342 369";
const MARK_ASPECT = 342 / 369;
const DOT_RADIUS = 34.2;

const MARK_DOTS = [
  { cx: 171, cy: 34.17 },
  { cx: 34.2, cy: 109.33 },
  { cx: 307.8, cy: 109.33 },
  { cx: 171, cy: 184.5 },
  { cx: 102.6, cy: 222.08 },
  { cx: 239.4, cy: 222.08 },
  { cx: 34.2, cy: 259.67 },
  { cx: 171, cy: 259.67 },
  { cx: 307.8, cy: 259.67 },
  { cx: 171, cy: 334.83 },
] as const;

export interface ReintersectGlyphProps {
  size: number;
  color?: string;
}

export const ReintersectGlyph = ({ size, color }: ReintersectGlyphProps) => {
  const theme = useTheme();

  return (
    <Svg width={size * MARK_ASPECT} height={size} viewBox={MARK_VIEW_BOX}>
      {MARK_DOTS.map((dot) => (
        <Circle
          key={`${dot.cx}:${dot.cy}`}
          cx={dot.cx}
          cy={dot.cy}
          r={DOT_RADIUS}
          fill={color ?? theme.foreground}
        />
      ))}
    </Svg>
  );
};
