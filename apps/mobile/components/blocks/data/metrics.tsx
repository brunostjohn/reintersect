import type {
  MetricAttrs,
  MetricDelta,
  NumberDisplay,
} from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import {
  deltaView,
  formatBlockNumber,
  METRIC_GAP_PX,
  METRIC_TILE_MIN_PX,
  metricColumns,
  SPARKLINE_HEIGHT,
  SPARKLINE_WIDTH,
  sparklinePath,
  sparklinePoints,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { createContext, useContext, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { BlockGlyph } from "@/components/blocks/core/BlockGlyph";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { TONE_CLASSES, useToneInk } from "@/components/blocks/core/tones";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useMeasuredWidth } from "@/components/blocks/core/width";
import { useTheme } from "@/hooks/useTheme";

const COMPACT_TILE_BELOW_PX = 160;

const COMPACT_VALUE_CLASS =
  "text-xl font-semibold leading-[26px] tracking-tight tabular-nums text-foreground";

const FLUID_TILE = { flexGrow: 1, flexBasis: METRIC_TILE_MIN_PX } as const;

interface TileWidthOptions {
  readonly width: number;
  readonly count: number;
}

const tileWidth = ({ width, count }: TileWidthOptions) => {
  const columns = metricColumns({ count, width });

  return (width - METRIC_GAP_PX * (columns - 1)) / columns;
};

const TileWidthContext = createContext<number | undefined>(undefined);

interface MetricsGridProps {
  readonly count: number;
  readonly children: ReactNode;
}

const MetricsGrid = ({ count, children }: MetricsGridProps) => {
  const { width, onLayout } = useMeasuredWidth();

  return (
    <View className="min-w-0 flex-row flex-wrap" style={{ gap: METRIC_GAP_PX }} onLayout={onLayout}>
      <TileWidthContext value={tileWidth({ width, count })}>{children}</TileWidthContext>
    </View>
  );
};

export const MetricsNode = ({ node, children }: NodeRendererProps) => (
  <MetricsGrid count={node.content?.length ?? 0}>{children}</MetricsGrid>
);

const shownNumber = (value: number, display: NumberDisplay) =>
  formatBlockNumber({ ...display, value, density: "full", hydrated: true });

interface SparklineProps {
  readonly values: ReadonlyArray<number>;
  readonly display: NumberDisplay;
}

const Sparkline = ({ values, display }: SparklineProps) => {
  const theme = useTheme();
  const [width, setWidth] = useState(SPARKLINE_WIDTH);
  const points = sparklinePoints(values);
  const inset = points[0]?.x ?? 0;
  const scale = (width - inset * 2) / (SPARKLINE_WIDTH - inset * 2);
  const fitted = Array.map(points, ({ x, y }) => ({ x: inset + (x - inset) * scale, y }));

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.integration_blocks_data_metric_trend({
        first: shownNumber(values[0] ?? 0, display).text,
        last: shownNumber(values.at(-1) ?? 0, display).text,
      })}
      className="min-w-10 max-w-[72px] flex-1"
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
    >
      <Svg width={width} height={SPARKLINE_HEIGHT} viewBox={`0 0 ${width} ${SPARKLINE_HEIGHT}`}>
        <Polyline
          points={sparklinePath(fitted)}
          fill="none"
          stroke={theme.mutedForeground}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {Option.match(Array.last(fitted), {
          onNone: () => null,
          onSome: ({ x, y }) => <Circle cx={x} cy={y} r={2.5} fill={theme.foreground} />,
        })}
      </Svg>
    </View>
  );
};

interface MetricDeltaLineProps {
  readonly delta: MetricDelta;
  readonly display: NumberDisplay;
}

const MetricDeltaLine = ({ delta, display }: MetricDeltaLineProps) => {
  const view = deltaView({ delta, metric: display, hydrated: true });
  const ink = useToneInk(view.tone);

  return (
    <View
      accessible
      accessibilityLabel={view.spoken}
      className="min-w-0 flex-row items-center gap-1"
    >
      <BlockGlyph name={view.glyph} size={14} color={ink} />
      <Text
        className={cn("shrink tabular-nums", BLOCK_UI_TYPE.caption, TONE_CLASSES[view.tone].ink)}
      >
        {view.text}
      </Text>
    </View>
  );
};

export interface MetricProps {
  readonly attrs: MetricAttrs;
}

export const Metric = ({ attrs }: MetricProps) => {
  const width = useContext(TileWidthContext);
  const display = { format: attrs.format, unit: attrs.unit, currency: attrs.currency };
  const value = shownNumber(attrs.value, display);
  const compact = width !== undefined && width < COMPACT_TILE_BELOW_PX;

  return (
    <View
      testID="metricTile"
      className="min-w-0 gap-1 rounded-lg bg-foreground/[0.04] px-3 py-2.5"
      style={width === undefined ? FLUID_TILE : { width }}
    >
      <BlockLabel labelRole="meta" text={attrs.label} className={BLOCK_UI_TYPE.meta} />
      <View className="min-w-0 flex-row flex-wrap items-end gap-x-3 gap-y-1">
        <Text
          accessibilityLabel={value.exact}
          className={cn(
            "min-w-0 shrink",
            compact ? COMPACT_VALUE_CLASS : BLOCK_UI_TYPE.metricValue,
          )}
        >
          {value.text}
        </Text>
        {attrs.trend === undefined ? null : <Sparkline values={attrs.trend} display={display} />}
      </View>
      {attrs.delta === undefined ? null : <MetricDeltaLine delta={attrs.delta} display={display} />}
    </View>
  );
};
