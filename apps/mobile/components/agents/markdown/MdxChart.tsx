import type { ChartKind } from "./chartData";
import type { ChartPoint, MdxBlockProps } from "./types";
import { SANS_FONT_FAMILY, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, G, Line, Path, Text as SvgText } from "react-native-svg";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { enumAttr, stringAttr } from "./attrs";
import {
  axisLabelVisible,
  CHART_KINDS,
  CHART_PALETTE,
  chartBandPadding,
  chartPoints,
  formatChartValue,
  LABELED_POINTS_MAX,
  monotonePath,
} from "./chartData";
import { MdxPieChart } from "./MdxPieChart";

const HEIGHT = 200;
const TOP = 20;
const BOTTOM = 22;
const SIDE = 16;
const LABEL_SIZE = 11;
const BAR_RADIUS = 6;

interface CartesianPlotProps {
  kind: Exclude<ChartKind, "pie">;
  points: readonly ChartPoint[];
  width: number;
}

const barPath = (left: number, right: number, top: number, bottom: number) => {
  const radius = Math.min(BAR_RADIUS, (right - left) / 2, bottom - top);
  // i18n-ignore: SVG path data
  return `M${left},${bottom} L${left},${top + radius} Q${left},${top} ${left + radius},${top} L${right - radius},${top} Q${right},${top} ${right},${top + radius} L${right},${bottom} Z`;
};

const CartesianPlot = ({ kind, points, width }: CartesianPlotProps) => {
  const theme = useTheme();
  const [color] = CHART_PALETTE[useResolvedScheme()];
  const values = points.map((point) => point.value);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const floor = kind === "line" ? Math.max(0, min - (max - min) * 0.25) : 0;
  const ceiling = max > floor ? max : floor + 1;
  const bottom = HEIGHT - BOTTOM;
  const yOf = (value: number) => bottom - ((value - floor) / (ceiling - floor)) * (bottom - TOP);
  const inner = width - SIDE * 2;
  const step = inner / points.length;
  const band = step * (1 - chartBandPadding(points.length));
  const xOf = (index: number) => {
    if (kind === "bar") return SIDE + step * (index + 0.5);
    return points.length === 1 ? width / 2 : SIDE + (inner * index) / (points.length - 1);
  };
  const coordinates = points.map((point, index) => ({ x: xOf(index), y: yOf(point.value) }));
  const curve = monotonePath(coordinates);
  const labelled = points.length <= LABELED_POINTS_MAX;

  return (
    <Svg width={width} height={HEIGHT}>
      <Line x1={SIDE} x2={width - SIDE} y1={bottom} y2={bottom} stroke={theme.border} />
      {kind === "bar"
        ? coordinates.map(({ x, y }, index) => (
            <Path
              // biome-ignore lint/suspicious/noArrayIndexKey: chart points are positional
              key={index}
              d={barPath(x - band / 2, x + band / 2, y, bottom)}
              fill={color}
            />
          ))
        : null}
      {kind === "area" ? (
        <Path
          d={`${curve} L${coordinates.at(-1)?.x ?? SIDE},${bottom} L${coordinates[0]?.x ?? SIDE},${bottom} Z`}
          fill={color}
          fillOpacity={0.08}
        />
      ) : null}
      {kind === "bar" ? null : <Path d={curve} stroke={color} strokeWidth={2} fill="none" />}
      {kind === "line"
        ? coordinates.map(({ x, y }, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: chart points are positional
            <Circle key={index} cx={x} cy={y} r={3} fill={color} />
          ))
        : null}
      {points.map((point, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: chart points are positional
        <G key={index}>
          {labelled ? (
            <SvgText
              x={coordinates[index]?.x}
              y={(coordinates[index]?.y ?? bottom) - 7}
              fontSize={LABEL_SIZE}
              fontFamily={SANS_FONT_FAMILY}
              fill={theme.mutedForeground}
              textAnchor="middle"
            >
              {formatChartValue(point.value)}
            </SvgText>
          ) : null}
          {axisLabelVisible(index, points.length) ? (
            <SvgText
              x={coordinates[index]?.x}
              y={HEIGHT - 6}
              fontSize={LABEL_SIZE}
              fontFamily={SANS_FONT_FAMILY}
              fill={theme.mutedForeground}
              textAnchor="middle"
            >
              {point.label}
            </SvgText>
          ) : null}
        </G>
      ))}
    </Svg>
  );
};

export const MdxChart = ({ token }: MdxBlockProps) => {
  const [width, setWidth] = useState(0);
  const kind = enumAttr({ values: CHART_KINDS, value: token.attributes.kind, fallback: "bar" });
  const title = stringAttr(token.attributes.title);
  const unit = stringAttr(token.attributes.unit);
  const points = chartPoints(token);
  if (points.length === 0) return null;

  const summary = points.map((point) => `${point.label}: ${formatChartValue(point.value)}`);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={[title, unit, ...summary].filter(Boolean).join(", ")}
      className="gap-2"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {title !== undefined || unit !== undefined ? (
        <View className="flex-row items-baseline justify-between gap-2">
          <Text className="min-w-0 shrink font-medium text-subhead" numberOfLines={2}>
            {title ?? ""}
          </Text>
          {unit ? <Text className="text-caption1 text-muted-foreground">{unit}</Text> : null}
        </View>
      ) : null}
      {kind === "pie" ? (
        <MdxPieChart points={points} />
      ) : (
        <View style={{ height: HEIGHT }}>
          {width > 0 ? <CartesianPlot kind={kind} points={points} width={width} /> : null}
        </View>
      )}
    </View>
  );
};
