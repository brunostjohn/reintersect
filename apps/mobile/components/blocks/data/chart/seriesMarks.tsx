import type { ChartMarker, ChartSeriesIdentity } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { PlotFrame, SeriesStyle } from "./types";
import { sparklinePath } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Match } from "effect";
import {
  Circle,
  Defs,
  G,
  Path,
  Pattern,
  Polygon,
  Polyline,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import { useTheme } from "@/hooks/useTheme";

export const AXIS_FONT_SIZE = 12;
export const AXIS_FONT_FAMILY = "Geist";

const VALUE_LABEL_OFFSET = 6;
const BAR_RADIUS = 4;
const MARKER_RADIUS = 4;
const PATTERN_SIZE = 6;
const LINE_WIDTH = 2;

interface MarkerProps {
  readonly marker: ChartMarker;
  readonly x: number;
  readonly y: number;
  readonly color: string;
  readonly outline?: string;
  readonly radius?: number;
}

export const SeriesMarker = ({
  marker,
  x,
  y,
  color,
  outline,
  radius = MARKER_RADIUS,
}: MarkerProps) => {
  const stroke = { stroke: outline, strokeWidth: outline === undefined ? undefined : 1.5 };

  return Match.value(marker).pipe(
    Match.when("circle", () => <Circle cx={x} cy={y} r={radius} fill={color} {...stroke} />),
    Match.when("square", () => (
      <Rect
        x={x - radius}
        y={y - radius}
        width={radius * 2}
        height={radius * 2}
        fill={color}
        {...stroke}
      />
    )),
    Match.orElse(() => (
      <Polygon
        points={sparklinePath([
          { x, y: y - radius - 1 },
          { x: x + radius + 1, y: y + radius },
          { x: x - radius - 1, y: y + radius },
        ])}
        fill={color}
        {...stroke}
      />
    )),
  );
};

export const patternIdOf = (base: string, index: number) => `${base}-pattern-${index}`;

interface SeriesPatternsProps {
  readonly base: string;
  readonly styles: ReadonlyArray<SeriesStyle>;
}

export const SeriesPatterns = ({ base, styles }: SeriesPatternsProps) => (
  <Defs>
    {styles.map(({ color, identity }, index) => (
      <Pattern
        // biome-ignore lint/suspicious/noArrayIndexKey: series patterns are positional
        key={index}
        id={patternIdOf(base, index)}
        width={PATTERN_SIZE}
        height={PATTERN_SIZE}
        patternUnits="userSpaceOnUse"
      >
        <Rect width={PATTERN_SIZE} height={PATTERN_SIZE} fill={color} fillOpacity={0.2} />
        {identity.pattern === "hatch" ? (
          <Path d={`M0,${PATTERN_SIZE} L${PATTERN_SIZE},0`} stroke={color} strokeWidth={1.5} />
        ) : null}
        {identity.pattern === "dots" ? (
          <Circle cx={PATTERN_SIZE / 2} cy={PATTERN_SIZE / 2} r={1.25} fill={color} />
        ) : null}
      </Pattern>
    ))}
  </Defs>
);

const barFill = (identity: ChartSeriesIdentity, color: string, patternId: string) =>
  identity.pattern === "solid" ? color : `url(#${patternId})`;

interface BarSeriesProps {
  readonly frame: PlotFrame;
  readonly values: ReadonlyArray<number>;
  readonly style: SeriesStyle;
  readonly slot: { readonly index: number; readonly count: number };
  readonly patternId: string;
  readonly labels: ReadonlyArray<string | undefined>;
}

export const BarSeries = ({ frame, values, style, slot, patternId, labels }: BarSeriesProps) => {
  const theme = useTheme();
  const fill = barFill(style.identity, style.color, patternId);
  const outlined = style.identity.pattern !== "solid";

  return values.map((value, index) => {
    const x = frame.xOf(index) + frame.barWidth * (slot.index - slot.count / 2);
    const end = frame.yOf(value);
    const y = Math.min(end, frame.baseline);
    const height = Math.abs(end - frame.baseline);
    const above = value >= 0;
    const label = labels[index];

    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: chart points are positional
      <G key={index}>
        <Rect
          x={x}
          y={y}
          width={frame.barWidth}
          height={height}
          rx={Math.min(BAR_RADIUS, height / 2)}
          fill={fill}
          stroke={outlined ? style.color : undefined}
          strokeWidth={outlined ? 1 : undefined}
        />
        {label === undefined ? null : (
          <SvgText
            x={frame.xOf(index)}
            y={above ? y - VALUE_LABEL_OFFSET : y + height + VALUE_LABEL_OFFSET + AXIS_FONT_SIZE}
            fontSize={AXIS_FONT_SIZE}
            fontFamily={AXIS_FONT_FAMILY}
            fill={theme.foreground}
            textAnchor="middle"
          >
            {label}
          </SvgText>
        )}
      </G>
    );
  });
};

interface LineSeriesProps {
  readonly frame: PlotFrame;
  readonly values: ReadonlyArray<number>;
  readonly style: SeriesStyle;
  readonly area: boolean;
  readonly marked: boolean;
}

export const LineSeries = ({ frame, values, style, area, marked }: LineSeriesProps) => {
  const theme = useTheme();
  const points = Array.map(values, (value, index) => ({
    x: frame.xOf(index),
    y: frame.yOf(value),
  }));
  const edges = { from: frame.xOf(0), to: frame.xOf(values.length - 1) };

  return (
    <>
      {area ? (
        <Polygon
          points={sparklinePath([
            { x: edges.from, y: frame.baseline },
            ...points,
            { x: edges.to, y: frame.baseline },
          ])}
          fill={style.color}
          fillOpacity={0.1}
        />
      ) : null}
      <Polyline
        points={sparklinePath(points)}
        fill="none"
        stroke={style.color}
        strokeWidth={LINE_WIDTH}
        strokeDasharray={style.identity.dashArray}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {marked
        ? points.map(({ x, y }, index) => (
            <SeriesMarker
              // biome-ignore lint/suspicious/noArrayIndexKey: chart points are positional
              key={index}
              marker={style.identity.marker}
              x={x}
              y={y}
              color={style.color}
              outline={theme.background}
            />
          ))
        : null}
    </>
  );
};
