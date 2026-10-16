import type { ChartAttrs, NumberDisplay } from "@reintersect/tiptap/isomorphic/blockUi";
import { chartLabels, formatBlockNumber } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Number, Option } from "effect";

const FULL_TURN = Math.PI * 2;

const AXIS_GLYPH_WIDTH = 7;

export const measureAxisText = (text: string) => Array.fromIterable(text).length * AXIS_GLYPH_WIDTH;

export const displayOf = ({
  format,
  unit,
  currency,
}: Pick<ChartAttrs, "format" | "unit" | "currency">): NumberDisplay => ({ format, unit, currency });

interface ChartNumberOptions {
  readonly value: number;
  readonly display: NumberDisplay;
}

export const chartNumber = ({ value, display }: ChartNumberOptions) =>
  formatBlockNumber({ ...display, value, density: "full", hydrated: true });

export interface DonutArc {
  readonly from: number;
  readonly to: number;
  readonly full: boolean;
}

export const donutArcs = (values: ReadonlyArray<number>) => {
  const total = Number.sumAll(values);
  const visible = Array.filter(values, (value) => value > 0).length;
  const edges = Array.scan(values, 0, (angle, value) =>
    total > 0 ? angle + (value / total) * FULL_TURN : angle,
  );

  return Array.map(
    values,
    (value, index): Option.Option<DonutArc> =>
      value > 0
        ? Option.some({ from: edges[index], to: edges[index + 1], full: visible === 1 })
        : Option.none(),
  );
};

export interface ArcPathOptions {
  readonly center: number;
  readonly outer: number;
  readonly inner: number;
  readonly arc: DonutArc;
}

const polar = (center: number, radius: number, angle: number) =>
  `${center + radius * Math.sin(angle)},${center - radius * Math.cos(angle)}`;

export const arcPath = ({ center, outer, inner, arc: { from, to } }: ArcPathOptions) => {
  const large = to - from > Math.PI ? 1 : 0;

  // i18n-ignore: SVG path data
  return `M${polar(center, outer, from)} A${outer},${outer} 0 ${large} 1 ${polar(center, outer, to)} L${polar(center, inner, to)} A${inner},${inner} 0 ${large} 0 ${polar(center, inner, from)} Z`;
};

export const chartSummary = (
  attrs: Pick<ChartAttrs, "title" | "series" | "format" | "unit" | "currency">,
) => {
  const display = displayOf(attrs);
  const single = attrs.series.length === 1;
  const valueAt = (index: number) =>
    Array.join(
      Array.filterMap(attrs.series, ({ name, points }) =>
        Option.map(Array.get(points, index), ({ value }) => {
          const shown = chartNumber({ value, display }).exact;

          return single ? shown : `${name} ${shown}`;
        }),
      ),
      ", ",
    );

  return Array.join(
    [
      attrs.title,
      ...Array.map(chartLabels(attrs.series), (label, index) => `${label}: ${valueAt(index)}`),
    ],
    ". ",
  );
};
