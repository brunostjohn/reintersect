import type { ChartSeries, NumberDisplay } from "#isomorphic/blockUi/index.ts";
import type { ChartRow, ChartSlot } from "./types.ts";
import { Array, Number, Option, pipe, Record } from "effect";
import { formatBlockNumber } from "./number.ts";

export type ChartDash = "solid" | "dashed" | "dotted";

export type ChartMarker = "circle" | "square" | "triangle";

export type ChartPattern = "solid" | "hatch" | "dots";

export interface ChartSeriesIdentity {
  readonly slot: ChartSlot;
  readonly dash: ChartDash;
  readonly dashArray: string | undefined;
  readonly marker: ChartMarker;
  readonly pattern: ChartPattern;
}

export type ChartDataState = "ok" | "empty";

export interface AxisTick {
  readonly index: number;
  readonly label: string;
  readonly full: string;
  readonly truncated: boolean;
}

export interface XAxisLayout {
  readonly ticks: ReadonlyArray<AxisTick>;
  readonly stride: number;
  readonly band: number;
}

export interface YAxisTick {
  readonly value: number;
  readonly label: string;
}

export interface YAxisLayout {
  readonly ticks: ReadonlyArray<YAxisTick>;
  readonly min: number;
  readonly max: number;
  readonly gutter: number;
}

export type MeasureText = (text: string) => number;

export const CHART_SERIES_IDENTITIES = [
  { slot: 1, dash: "solid", dashArray: undefined, marker: "circle", pattern: "solid" },
  { slot: 2, dash: "dashed", dashArray: "6 4", marker: "square", pattern: "hatch" },
  { slot: 3, dash: "dotted", dashArray: "1 4", marker: "triangle", pattern: "dots" },
] as const satisfies readonly [ChartSeriesIdentity, ChartSeriesIdentity, ChartSeriesIdentity];

export const CHART_SLICE_SLOTS = [1, 2, 3, 4, 5] as const satisfies ReadonlyArray<ChartSlot>;

export const CSS_CHART_COLOR = (slot: ChartSlot) => `var(--block-chart-${slot})`;

export const DONUT_OTHER_BELOW = 0.02;

export const MARKED_POINTS_MAX = 12;

export const LABELED_BARS_MAX = 8;

const AXIS_LABELS_MAX = 8;

const BAR_THICKNESS_MAX = 24;

const TICK_PADDING_PX = 4;

const GUTTER_PADDING_PX = 8;

const Y_TICKS_MAX = 5;

const NICE_MULTIPLIERS = [1, 2, 5, 10, 20, 50, 100] as const;

const ELLIPSIS = "…";

const seriesKey = (index: number) => `s${index}`;

export const chartLabels = (series: ReadonlyArray<ChartSeries>) =>
  pipe(
    Array.head(series),
    Option.map(({ points }) => Array.map(points, ({ label }) => label)),
    Option.getOrElse((): ReadonlyArray<string> => []),
  );

export const chartRows = (series: ReadonlyArray<ChartSeries>) =>
  Array.map(
    chartLabels(series),
    (label, index): ChartRow => ({
      label,
      ...Record.fromEntries(
        Array.filterMap(series, ({ points }, seriesIndex) =>
          Option.map(
            Array.get(points, index),
            ({ value }) => [seriesKey(seriesIndex), value] as const,
          ),
        ),
      ),
    }),
  );

export const chartSeriesConfig = (
  series: ReadonlyArray<ChartSeries>,
  colorOf: (slot: ChartSlot) => string = CSS_CHART_COLOR,
) =>
  Array.map(series, ({ name }, index) => {
    const identity: ChartSeriesIdentity =
      CHART_SERIES_IDENTITIES[index] ?? CHART_SERIES_IDENTITIES[0];

    return { key: seriesKey(index), label: name, color: colorOf(identity.slot), identity };
  });

export const chartDataState = (series: ReadonlyArray<ChartSeries>): ChartDataState =>
  Array.every(series, ({ points }) => Array.every(points, ({ value }) => value === 0))
    ? "empty"
    : "ok";

export interface DonutSlicesOptions {
  readonly series: ReadonlyArray<ChartSeries>;
  readonly otherLabel: string;
  readonly colorOf?: ((slot: ChartSlot) => string) | undefined;
}

interface SliceShare {
  readonly label: string;
  readonly value: number;
  readonly share: number;
}

const withOther = (slices: ReadonlyArray<SliceShare>, otherLabel: string) => {
  const [kept, small] = Array.partition(slices, ({ share }) => share < DONUT_OTHER_BELOW);

  if (small.length < 2) return slices;

  return [
    ...kept,
    {
      label: otherLabel,
      value: Number.sumAll(Array.map(small, ({ value }) => value)),
      share: Number.sumAll(Array.map(small, ({ share }) => share)),
    },
  ];
};

export const donutSlices = ({
  series,
  otherLabel,
  colorOf = CSS_CHART_COLOR,
}: DonutSlicesOptions) => {
  const points = pipe(
    Array.head(series),
    Option.map((first) => first.points),
    Option.getOrElse((): ChartSeries["points"] => []),
  );
  const total = Number.sumAll(Array.map(points, ({ value }) => value));
  const shares = Array.map(
    points,
    ({ label, value }): SliceShare => ({ label, value, share: total > 0 ? value / total : 0 }),
  );

  return Array.map(withOther(shares, otherLabel), (slice, index) => ({
    ...slice,
    color: colorOf(CHART_SLICE_SLOTS[index] ?? CHART_SLICE_SLOTS[0]),
  }));
};

export const axisTicks = (labels: ReadonlyArray<string>) => {
  if (labels.length <= AXIS_LABELS_MAX) return undefined;

  const stride = Math.ceil(labels.length / AXIS_LABELS_MAX);

  return Array.filter(labels, (_, index) => index % stride === 0);
};

interface BandPaddingOptions {
  readonly width: number | undefined;
  readonly bands: number;
  readonly seriesCount: number;
}

export const barBandPadding = ({ width, bands, seriesCount }: BandPaddingOptions) => {
  if (width === undefined || width <= 0 || bands === 0) return 0.4;

  const step = width / bands;
  const bar = Math.min(BAR_THICKNESS_MAX * seriesCount, step * 0.7);

  return Math.min(Math.max(1 - bar / step, 0.2), 0.95);
};

const graphemesOf = (text: string) =>
  Option.match(
    Option.liftThrowable(() => new Intl.Segmenter(undefined, { granularity: "grapheme" }))(),
    {
      onNone: () => Array.fromIterable(text),
      onSome: (segmenter) =>
        Array.map(Array.fromIterable(segmenter.segment(text)), ({ segment }) => segment),
    },
  );

interface TruncateOptions {
  readonly text: string;
  readonly width: number;
  readonly measure: MeasureText;
}

const ellipsized = ({ text, width, measure }: TruncateOptions) => {
  const graphemes = graphemesOf(text);
  const cut = (length: number) =>
    `${Array.join(Array.take(graphemes, length), "").trimEnd()}${ELLIPSIS}`;

  return pipe(
    Array.findLast(
      Array.range(0, Math.max(0, graphemes.length - 1)),
      (length) => measure(cut(length)) <= width,
    ),
    Option.map(cut),
    Option.getOrElse(() => ELLIPSIS),
  );
};

export interface XAxisLayoutOptions {
  readonly labels: ReadonlyArray<string>;
  readonly width: number;
  readonly measure: MeasureText;
}

export const xAxisLayout = ({ labels, width, measure }: XAxisLayoutOptions): XAxisLayout => {
  const band = labels.length > 0 ? width / labels.length : 0;
  const placed = Array.map(labels, (label, index) => ({ label, index }));
  const shownAt = (every: number) => Array.filter(placed, ({ index }) => index % every === 0);
  const room = (every: number) => every * band - TICK_PADDING_PX;
  const widest = Math.max(1, Math.ceil(labels.length / 2));
  const stride = pipe(
    Array.findFirst(Array.range(1, widest), (candidate) =>
      Array.every(shownAt(candidate), ({ label }) => measure(label) <= room(candidate)),
    ),
    Option.getOrElse(() => widest),
  );

  return {
    stride,
    band,
    ticks: Array.map(shownAt(stride), ({ label, index }): AxisTick => {
      const fits = measure(label) <= room(stride);

      return {
        index,
        label: fits ? label : ellipsized({ text: label, width: room(stride), measure }),
        full: label,
        truncated: !fits,
      };
    }),
  };
};

const spanOf = (values: ReadonlyArray<number>) => {
  const low = Math.min(...values);
  const high = Math.max(...values);

  if (values.length === 0 || (low === 0 && high === 0)) return [0, 1] as const;
  if (low === high) return [low - Math.abs(low), high + Math.abs(high)] as const;

  return [low, high] as const;
};

const tickCount = (low: number, high: number, step: number) =>
  Math.ceil(high / step) - Math.floor(low / step) + 1;

const niceStep = (low: number, high: number) => {
  const magnitude = 10 ** Math.floor(Math.log10((high - low) / Y_TICKS_MAX));

  return pipe(
    Array.findFirst(
      NICE_MULTIPLIERS,
      (multiplier) => tickCount(low, high, multiplier * magnitude) <= Y_TICKS_MAX,
    ),
    Option.getOrElse(() => NICE_MULTIPLIERS[NICE_MULTIPLIERS.length - 1]),
    (multiplier) => multiplier * magnitude,
  );
};

const cleanTick = (value: number) => +value.toPrecision(12) || 0;

export interface YAxisLayoutOptions {
  readonly values: ReadonlyArray<number>;
  readonly display: NumberDisplay;
  readonly measure: MeasureText;
  readonly hydrated: boolean;
  readonly includeZero?: boolean | undefined;
}

export const yAxisLayout = ({
  values,
  display,
  measure,
  hydrated,
  includeZero = false,
}: YAxisLayoutOptions): YAxisLayout => {
  const [low, high] = spanOf(includeZero ? [...values, 0] : values);
  const step = niceStep(low, high);
  const start = Math.floor(low / step);
  const stop = Math.ceil(high / step);
  const ticks = Array.map(Array.range(start, stop), (index): YAxisTick => {
    const value = cleanTick(index * step);

    return {
      value,
      label: formatBlockNumber({ ...display, value, density: "axis", hydrated }).text,
    };
  });

  return {
    ticks,
    min: cleanTick(start * step),
    max: cleanTick(stop * step),
    gutter: Math.max(0, ...Array.map(ticks, ({ label }) => measure(label))) + GUTTER_PADDING_PX,
  };
};

export interface ValueLabelFitsOptions {
  readonly label: string;
  readonly band: number;
  readonly measure: MeasureText;
}

export const valueLabelFits = ({ label, band, measure }: ValueLabelFitsOptions) =>
  measure(label) + TICK_PADDING_PX <= band;
