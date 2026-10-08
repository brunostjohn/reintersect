import type { ChartPoint } from "./types";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useResolvedScheme } from "@/hooks/useTheme";
import { CHART_PALETTE, chartSlices, formatChartValue } from "./chartData";

const SIZE = 200;
const OUTER = SIZE / 2;
const INNER = OUTER * 0.62;
const PAD_ANGLE = 0.02;
const FULL_TURN = Math.PI * 2;

const polar = (radius: number, angle: number) =>
  `${OUTER + radius * Math.sin(angle)},${OUTER - radius * Math.cos(angle)}`;

const slicePath = (from: number, to: number) => {
  const large = to - from > Math.PI ? 1 : 0;
  // i18n-ignore: SVG path data
  return `M${polar(OUTER, from)} A${OUTER},${OUTER} 0 ${large} 1 ${polar(OUTER, to)} L${polar(INNER, to)} A${INNER},${INNER} 0 ${large} 0 ${polar(INNER, from)} Z`;
};

const sliceAngles = (slices: readonly ChartPoint[]) => {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  const pad = slices.length > 1 ? PAD_ANGLE : 0;
  const edges = Array.scan(slices, 0, (angle, slice) => angle + (slice.value / total) * FULL_TURN);
  return slices.map((_, index) => {
    const from = (edges[index] ?? 0) + pad / 2;
    const to = Math.min(edges[index + 1] ?? 0, FULL_TURN - 0.0001) - pad / 2;
    return { from, to: Math.max(from, to) };
  });
};

export const MdxPieChart = ({ points }: { points: readonly ChartPoint[] }) => {
  const palette = CHART_PALETTE[useResolvedScheme()];
  const slices = chartSlices(points);
  const angles = sliceAngles(slices);

  return (
    <View className="items-center gap-3">
      <Svg width={SIZE} height={SIZE}>
        {slices.map((slice, index) =>
          slice.value > 0 ? (
            <Path
              // biome-ignore lint/suspicious/noArrayIndexKey: chart slices are positional
              key={index}
              d={slicePath(angles[index]?.from ?? 0, angles[index]?.to ?? 0)}
              fill={palette[index % palette.length]}
            />
          ) : null,
        )}
      </Svg>
      <View className="flex-row flex-wrap justify-center gap-x-4 gap-y-1.5">
        {slices.map((slice, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: chart slices are positional
          <View key={index} className="flex-row items-center gap-1.5">
            <View
              className="size-2.5 rounded-full"
              style={{ backgroundColor: palette[index % palette.length] }}
            />
            <Text className="text-footnote">{slice.label}</Text>
            <Text className="text-footnote text-muted-foreground tabular-nums">
              {formatChartValue(slice.value)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
};
