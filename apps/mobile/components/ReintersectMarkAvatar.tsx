import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useTheme } from "@/hooks/useTheme";

const MARK_VIEW_BOX = "0 0 342 369";
const MARK_ASPECT = 342 / 369;
const MARK_HEIGHT_RATIO = 0.62;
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

export interface ReintersectMarkAvatarProps {
  size?: number;
}

export const ReintersectMarkAvatar = ({ size = 28 }: ReintersectMarkAvatarProps) => {
  const theme = useTheme();
  const markHeight = size * MARK_HEIGHT_RATIO;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="items-center justify-center overflow-hidden rounded-full bg-muted"
      style={{ height: size, width: size }}
    >
      <Svg width={markHeight * MARK_ASPECT} height={markHeight} viewBox={MARK_VIEW_BOX}>
        {MARK_DOTS.map((dot) => (
          <Circle
            key={`${dot.cx}:${dot.cy}`}
            cx={dot.cx}
            cy={dot.cy}
            r={DOT_RADIUS}
            fill={theme.foreground}
          />
        ))}
      </Svg>
    </View>
  );
};
