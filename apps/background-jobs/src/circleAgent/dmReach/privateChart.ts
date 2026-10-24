import type { NumberFormat } from "@reintersect/tiptap/isomorphic/blockUi";
import type { VisualTag } from "#circleAgent/visualReply/index";
import type { PrivateTagText, PrivateValueDisplay } from "./types.ts";
import { Array, Option, pipe, Record } from "effect";
import {
  pairedChildren,
  selfClosingChildren,
  tagAttr,
  tagNumber,
} from "#circleAgent/visualReply/tags";
import {
  displayOf,
  markdownTable,
  mdxAttributes,
  projection,
  shownNumber,
} from "./privateMarkup.ts";

const NATIVE_CHART_FORMATS: ReadonlyArray<NumberFormat> = ["number", "percent"];

const PERCENT_POINTS = 100;

const POINT_PRECISION = 100;

const CHART_KINDS: Record.ReadonlyRecord<string, string> = {
  bar: "bar",
  line: "line",
  area: "area",
  donut: "pie",
};

interface ChartPoint {
  readonly label: string;
  readonly value: Option.Option<number>;
}

interface ChartSeries {
  readonly name: Option.Option<string>;
  readonly points: ReadonlyArray<ChartPoint>;
}

interface ChartShape {
  readonly tag: VisualTag;
  readonly text: PrivateTagText;
  readonly series: ReadonlyArray<ChartSeries>;
  readonly display: PrivateValueDisplay;
}

const chartSeries = (tag: VisualTag, text: PrivateTagText) =>
  Array.map(pairedChildren(tag.inner, "Series"), ({ attrs, inner }) => ({
    name: text.attr(attrs, "name"),
    points: Array.map(selfClosingChildren(inner, "Point"), (point) => ({
      label: Option.getOrElse(text.attr(point.attrs, "label"), () => ""),
      value: tagNumber(point.attrs, "value"),
    })),
  }));

const nativeChart = ({ tag, text, series, display }: ChartShape) => {
  const percent = Option.exists(display.format, (format) => format === "percent");
  const plotted = (value: number) =>
    percent ? Math.round(value * PERCENT_POINTS * POINT_PRECISION) / POINT_PRECISION : value;
  const points = pipe(
    Option.liftPredicate(series, (all) => all.length === 1),
    Option.flatMap(Array.head),
    Option.filter(() =>
      Option.match(display.format, {
        onNone: () => true,
        onSome: (format) => Array.contains(NATIVE_CHART_FORMATS, format),
      }),
    ),
    Option.flatMap(({ points: shown }) =>
      Option.all(
        Array.map(shown, ({ label, value }) =>
          Option.map(
            Option.filter(value, (amount) => amount >= 0),
            (amount) => ({ label, value: plotted(amount) }),
          ),
        ),
      ),
    ),
    Option.filter(Array.isNonEmptyReadonlyArray),
  );

  return Option.map(points, (shown) =>
    Array.join(
      [
        `<Chart${mdxAttributes([
          [
            "kind",
            Option.flatMap(tagAttr(tag.attrs, "type"), (type) => Record.get(CHART_KINDS, type)),
          ],
          ["title", text.attr(tag.attrs, "title")],
          ["unit", percent ? Option.some("%") : display.unit],
        ])}>`,
        ...Array.map(
          shown,
          ({ label, value }) =>
            `<Point${mdxAttributes([["label", Option.some(label)]])} value={${value}} />`,
        ),
        "</Chart>",
      ],
      "\n",
    ),
  );
};

const chartTable = ({ tag, text, series, display }: ChartShape) => {
  const labels = Array.dedupe(
    Array.flatMap(series, ({ points }) => Array.map(points, ({ label }) => label)),
  );
  const cell = (entry: ChartSeries, label: string) =>
    pipe(
      Array.findFirst(entry.points, (point) => point.label === label),
      Option.flatMap(({ value }) => value),
      Option.match({
        onNone: () => "",
        onSome: (value) => shownNumber({ value, display, signed: false }),
      }),
    );
  const body = Array.match(labels, {
    onEmpty: () => "",
    onNonEmpty: (shown) =>
      markdownTable(
        ["", ...Array.map(series, ({ name }) => Option.getOrElse(name, () => ""))],
        Array.map(shown, (label) => [label, ...Array.map(series, (entry) => cell(entry, label))]),
      ),
  });

  return projection({
    title: text.attr(tag.attrs, "title"),
    summary: text.attr(tag.attrs, "summary"),
    body,
  });
};

export const chartMarkdown = (tag: VisualTag, text: PrivateTagText) => {
  const shape = { tag, text, series: chartSeries(tag, text), display: displayOf(tag.attrs) };

  return Option.some(Option.getOrElse(nativeChart(shape), () => chartTable(shape)));
};
