// i18n-ignore-file: SVG path data and axis geometry, no visible copy
import type { MeasureText } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Number, Option, Order, pipe } from "effect";

export const PLOT_HEIGHT = 224;

export const PLOT_NOMINAL_WIDTH = 480;

export const PLOT_TOP = 8;

export const VALUE_LABEL_ROOM = 16;

export const X_AXIS_ROOM = 22;

export const END_LABEL_GAP = 8;

export const END_LABEL_SHARE_MAX = 0.25;

export const DONUT_SIZE_MAX = 220;

export const DONUT_INNER_RATIO = 0.62;

const END_LABEL_SPACING = 14;

const ESTIMATED_GLYPH_PX = 6.6;

const AXIS_FONT_SIZE = "12px";

const AXIS_FONT_WEIGHT = "500";

const FULL_TURN = 2 * Math.PI;

const TOP_ANGLE = -Math.PI / 2;

export interface PlotPoint {
  readonly x: number;
  readonly y: number;
}

export const estimateTextWidth: MeasureText = (text) =>
  Array.fromIterable(text).length * ESTIMATED_GLYPH_PX;

const axisFontOf = (element: Element) =>
  `${AXIS_FONT_WEIGHT} ${AXIS_FONT_SIZE} ${getComputedStyle(element).fontFamily}`;

const canvasTextMeasure = (font: string): MeasureText =>
  pipe(
    Option.fromNullable(document.createElement("canvas").getContext("2d")),
    Option.match({
      onNone: () => estimateTextWidth,
      onSome: (context) => {
        context.font = font;

        return (text: string) => context.measureText(text).width;
      },
    }),
  );

const axisMeasures = new Map<string, MeasureText>();

export const axisTextMeasure = (element: Element): MeasureText => {
  const font = axisFontOf(element);
  const known = axisMeasures.get(font);

  if (known !== undefined) return known;

  const measure = canvasTextMeasure(font);

  axisMeasures.set(font, measure);

  return measure;
};

export interface LinearScaleOptions {
  readonly domain: readonly [number, number];
  readonly range: readonly [number, number];
}

export const linearScale =
  ({ domain: [low, high], range: [start, end] }: LinearScaleOptions) =>
  (value: number) =>
    high === low ? (start + end) / 2 : start + ((value - low) / (high - low)) * (end - start);

const coordinate = (value: number) => Number.round(value, 2);

export const linePath = (points: ReadonlyArray<PlotPoint>) =>
  Array.join(
    Array.map(
      points,
      ({ x, y }, index) => `${index === 0 ? "M" : "L"}${coordinate(x)} ${coordinate(y)}`,
    ),
    " ",
  );

export interface AreaPathOptions {
  readonly points: ReadonlyArray<PlotPoint>;
  readonly baseline: number;
}

export const areaPath = ({ points, baseline }: AreaPathOptions) =>
  pipe(
    Option.all([Array.head(points), Array.last(points)]),
    Option.map(
      ([first, last]) =>
        `${linePath(points)} L${coordinate(last.x)} ${coordinate(baseline)} L${coordinate(first.x)} ${coordinate(baseline)} Z`,
    ),
    Option.getOrElse(() => ""),
  );

export interface EndLabel {
  readonly key: string;
  readonly y: number;
}

const LABEL_ORDER = Order.mapInput(Order.number, ({ y }: EndLabel) => y);

export interface SpreadLabelsOptions {
  readonly labels: ReadonlyArray<EndLabel>;
  readonly top: number;
  readonly bottom: number;
}

export const spreadLabels = ({ labels, top, bottom }: SpreadLabelsOptions) => {
  const pushedDown = Array.reduce(
    Array.sort(labels, LABEL_ORDER),
    Array.empty<EndLabel>(),
    (placed, label) =>
      Array.append(placed, {
        key: label.key,
        y: Option.match(Array.last(placed), {
          onNone: () => Math.max(label.y, top),
          onSome: (previous) => Math.max(label.y, previous.y + END_LABEL_SPACING),
        }),
      }),
  );
  const overflow = Option.match(Array.last(pushedDown), {
    onNone: () => 0,
    onSome: ({ y }) => Math.max(0, y - bottom),
  });

  return Array.map(pushedDown, ({ key, y }): EndLabel => ({ key, y: Math.max(top, y - overflow) }));
};

const polar = (radius: number, angle: number): PlotPoint => ({
  x: radius * Math.cos(angle),
  y: radius * Math.sin(angle),
});

export interface ArcPathOptions {
  readonly center: number;
  readonly outer: number;
  readonly inner: number;
  readonly start: number;
  readonly end: number;
}

const sectorPath = ({ center, outer, inner, start, end }: ArcPathOptions) => {
  const large = end - start > Math.PI ? 1 : 0;
  const at = (radius: number, angle: number) => {
    const point = polar(radius, TOP_ANGLE + angle);

    return `${coordinate(center + point.x)} ${coordinate(center + point.y)}`;
  };

  return `M${at(outer, start)} A${outer} ${outer} 0 ${large} 1 ${at(outer, end)} L${at(inner, end)} A${inner} ${inner} 0 ${large} 0 ${at(inner, start)} Z`;
};

export const arcPath = (options: ArcPathOptions) =>
  options.end - options.start < FULL_TURN - 1e-6
    ? sectorPath(options)
    : `${sectorPath({ ...options, end: options.start + Math.PI })} ${sectorPath({ ...options, start: options.start + Math.PI })}`;

export interface SliceAngle {
  readonly start: number;
  readonly end: number;
}

export const sliceAngles = (shares: ReadonlyArray<number>) =>
  Array.mapAccum(shares, 0, (start, share): [number, SliceAngle] => {
    const end = start + share * FULL_TURN;

    return [end, { start, end }];
  })[1];
