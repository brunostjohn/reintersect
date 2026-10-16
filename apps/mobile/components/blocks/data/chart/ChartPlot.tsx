import type { ChartAttrs, NumberDisplay } from "@reintersect/tiptap/isomorphic/blockUi";
import type { ChartColorOf, PlotFrame, PlotProps } from "./types";
import {
  barBandPadding,
  chartLabels,
  chartSeriesConfig,
  formatBlockNumber,
  LABELED_BARS_MAX,
  MARKED_POINTS_MAX,
  valueLabelFits,
  xAxisLayout,
  yAxisLayout,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Number } from "effect";
import { useId } from "react";
import { View } from "react-native";
import Svg, { G, Line, Text as SvgText } from "react-native-svg";
import { useMeasuredWidth } from "@/components/blocks/core/width";
import { useTheme } from "@/hooks/useTheme";
import { DONUT_MAX_SIZE, DonutPlot } from "./DonutPlot";
import { measureAxisText } from "./plotModel";
import {
  AXIS_FONT_FAMILY,
  AXIS_FONT_SIZE,
  BarSeries,
  LineSeries,
  patternIdOf,
  SeriesPatterns,
} from "./seriesMarks";

const PLOT_HEIGHT = 224;
const X_AXIS_HEIGHT = 20;
const TOP_INSET = 8;
const LABELED_TOP_INSET = 22;
const TICK_GAP = 4;
const END_LABEL_OFFSET = 8;

interface BarLabelsOptions {
  readonly values: ReadonlyArray<number>;
  readonly display: NumberDisplay;
  readonly band: number;
}

const barLabels = ({ values, display, band }: BarLabelsOptions) => {
  const labels = Array.map(
    values,
    (value) => formatBlockNumber({ ...display, value, density: "axis", hydrated: true }).text,
  );
  const fits = Array.every(labels, (label) =>
    valueLabelFits({ label, band, measure: measureAxisText }),
  );

  return fits ? labels : undefined;
};

const CartesianPlot = ({ attrs, display, width, colorOf }: PlotProps) => {
  const theme = useTheme();
  const base = useId();
  const labels = chartLabels(attrs.series);
  const series = chartSeriesConfig(attrs.series, colorOf);
  const valuesOf = (index: number) =>
    Array.map(attrs.series[index]?.points ?? [], ({ value }) => value);
  const y = yAxisLayout({
    values: Array.flatMap(attrs.series, ({ points }) => Array.map(points, ({ value }) => value)),
    display,
    measure: measureAxisText,
    hydrated: true,
    includeZero: attrs.kind !== "line",
  });
  const singleBar =
    attrs.kind === "bar" && series.length === 1 && labels.length <= LABELED_BARS_MAX;
  const valueLabels = singleBar
    ? barLabels({ values: valuesOf(0), display, band: width / Math.max(labels.length, 1) })
    : undefined;
  const left = valueLabels === undefined ? y.gutter : 0;
  const x = xAxisLayout({ labels, width: width - left, measure: measureAxisText });
  const top = valueLabels === undefined ? TOP_INSET : LABELED_TOP_INSET;
  const bottom = PLOT_HEIGHT - X_AXIS_HEIGHT;
  const yOf = (value: number) => bottom - ((value - y.min) / (y.max - y.min)) * (bottom - top);
  const padding = barBandPadding({
    width: width - left,
    bands: labels.length,
    seriesCount: series.length,
  });
  const frame: PlotFrame = {
    xOf: (index) => left + x.band * (index + 0.5),
    yOf,
    baseline: yOf(Number.clamp(0, { minimum: y.min, maximum: y.max })),
    barWidth: (x.band * (1 - padding)) / series.length,
  };
  const endLabels = attrs.kind !== "bar" && series.length <= 3;

  return (
    <Svg width={width} height={PLOT_HEIGHT}>
      <SeriesPatterns base={base} styles={series} />
      {y.ticks.map((tick) => (
        <G key={tick.value}>
          <Line
            x1={left}
            x2={width}
            y1={yOf(tick.value)}
            y2={yOf(tick.value)}
            stroke={theme.border}
            strokeOpacity={0.5}
          />
          {valueLabels === undefined ? (
            <SvgText
              x={left - TICK_GAP}
              y={yOf(tick.value) + AXIS_FONT_SIZE / 3}
              fontSize={AXIS_FONT_SIZE}
              fontFamily={AXIS_FONT_FAMILY}
              fill={theme.mutedForeground}
              textAnchor="end"
            >
              {tick.label}
            </SvgText>
          ) : null}
        </G>
      ))}
      {series.map((style, index) => (
        <G key={style.key}>
          {attrs.kind === "bar" ? (
            <BarSeries
              frame={frame}
              values={valuesOf(index)}
              style={style}
              slot={{ index, count: series.length }}
              patternId={patternIdOf(base, index)}
              labels={valueLabels ?? []}
            />
          ) : (
            <LineSeries
              frame={frame}
              values={valuesOf(index)}
              style={style}
              area={attrs.kind === "area"}
              marked={labels.length <= MARKED_POINTS_MAX}
            />
          )}
          {endLabels &&
          valueLabelFits({ label: style.label, band: x.band, measure: measureAxisText }) ? (
            <SvgText
              x={frame.xOf(labels.length - 1)}
              y={yOf(valuesOf(index).at(-1) ?? 0) - END_LABEL_OFFSET}
              fontSize={AXIS_FONT_SIZE}
              fontFamily={AXIS_FONT_FAMILY}
              fill={theme.foreground}
              textAnchor="end"
            >
              {style.label}
            </SvgText>
          ) : null}
        </G>
      ))}
      {x.ticks.map((tick) => (
        <SvgText
          key={tick.index}
          x={frame.xOf(tick.index)}
          y={PLOT_HEIGHT - 6}
          fontSize={AXIS_FONT_SIZE}
          fontFamily={AXIS_FONT_FAMILY}
          fill={theme.mutedForeground}
          textAnchor="middle"
        >
          {tick.label}
        </SvgText>
      ))}
    </Svg>
  );
};

export interface ChartPlotProps {
  readonly attrs: Pick<ChartAttrs, "kind" | "series">;
  readonly display: NumberDisplay;
  readonly colorOf: ChartColorOf;
}

export const ChartPlot = ({ attrs, display, colorOf }: ChartPlotProps) => {
  const { width, onLayout } = useMeasuredWidth();
  const donut = attrs.kind === "donut";
  const Plot = donut ? DonutPlot : CartesianPlot;

  return (
    <View
      className={donut ? "items-center" : undefined}
      style={{ height: donut ? Math.min(width, DONUT_MAX_SIZE) : PLOT_HEIGHT }}
      onLayout={onLayout}
    >
      {width > 0 ? <Plot attrs={attrs} display={display} width={width} colorOf={colorOf} /> : null}
    </View>
  );
};
