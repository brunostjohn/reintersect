import type { ChartAttrs, NumberDisplay } from "@reintersect/tiptap/isomorphic/blockUi";
import type { ChartSeriesIdentity } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import type { ChartColorOf } from "./types";
import { m } from "@reintersect/copy/messages";
import {
  chartSeriesConfig,
  donutSlices,
  formatBlockNumber,
  LIST_GRID,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { useId } from "react";
import { View } from "react-native";
import Svg, { Line, Rect } from "react-native-svg";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useTheme } from "@/hooks/useTheme";
import { chartNumber } from "./plotModel";
import { patternIdOf, SeriesMarker, SeriesPatterns } from "./seriesMarks";

const MARK_WIDTH = 18;
const MARK_HEIGHT = 10;
const SWATCH_SIZE = 10;

interface SeriesMarkProps {
  readonly kind: ChartAttrs["kind"];
  readonly color: string;
  readonly identity: ChartSeriesIdentity;
}

const SeriesMark = ({ kind, color, identity }: SeriesMarkProps) => {
  const theme = useTheme();
  const base = useId();

  if (kind === "bar") {
    return (
      <Svg width={SWATCH_SIZE} height={SWATCH_SIZE}>
        <SeriesPatterns base={base} styles={[{ color, identity }]} />
        <Rect
          width={SWATCH_SIZE}
          height={SWATCH_SIZE}
          rx={2}
          fill={identity.pattern === "solid" ? color : `url(#${patternIdOf(base, 0)})`}
          stroke={color}
          strokeWidth={identity.pattern === "solid" ? 0 : 1}
        />
      </Svg>
    );
  }

  return (
    <Svg width={MARK_WIDTH} height={MARK_HEIGHT}>
      <Line
        x1={1}
        x2={MARK_WIDTH - 1}
        y1={MARK_HEIGHT / 2}
        y2={MARK_HEIGHT / 2}
        stroke={color}
        strokeWidth={2}
        strokeDasharray={identity.dashArray}
        strokeLinecap="round"
      />
      <SeriesMarker
        marker={identity.marker}
        x={MARK_WIDTH / 2}
        y={MARK_HEIGHT / 2}
        color={color}
        outline={theme.background}
        radius={3}
      />
    </Svg>
  );
};

interface LegendEntryProps {
  readonly label: string;
  readonly mark: ReactNode;
  readonly value?: string;
}

const LegendEntry = ({ label, mark, value }: LegendEntryProps) => (
  <View className="min-w-0 max-w-full flex-row items-center gap-1.5">
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {mark}
    </View>
    <BlockLabel labelRole="column" text={label} className={BLOCK_UI_TYPE.meta} />
    {value === undefined ? null : (
      <Text className={cn("shrink-0 tabular-nums text-foreground", BLOCK_UI_TYPE.caption)}>
        {value}
      </Text>
    )}
  </View>
);

export interface ChartLegendProps {
  readonly attrs: Pick<ChartAttrs, "kind" | "series">;
  readonly display: NumberDisplay;
  readonly colorOf: ChartColorOf;
}

export const ChartLegend = ({ attrs, display, colorOf }: ChartLegendProps) => {
  if (attrs.kind === "donut") {
    const slices = donutSlices({
      series: attrs.series,
      otherLabel: m.integration_blocks_data_chart_other(),
      colorOf,
    });

    return (
      <View className="min-w-0 gap-1">
        {slices.map((slice, index) => (
          <LegendEntry
            // biome-ignore lint/suspicious/noArrayIndexKey: donut slices are positional and labels may repeat
            key={index}
            label={slice.label}
            mark={
              <View className="size-2.5 rounded-[3px]" style={{ backgroundColor: slice.color }} />
            }
            value={`${chartNumber({ value: slice.value, display }).text}${LIST_GRID.meta.separator}${
              formatBlockNumber({ value: slice.share, format: "percent", hydrated: true }).text
            }`}
          />
        ))}
      </View>
    );
  }

  const series = chartSeriesConfig(attrs.series, colorOf);

  if (series.length < 2) return null;

  return (
    <View className="min-w-0 flex-row flex-wrap items-center gap-x-4 gap-y-1">
      {series.map((entry) => (
        <LegendEntry
          key={entry.key}
          label={entry.label}
          mark={<SeriesMark kind={attrs.kind} color={entry.color} identity={entry.identity} />}
        />
      ))}
    </View>
  );
};
