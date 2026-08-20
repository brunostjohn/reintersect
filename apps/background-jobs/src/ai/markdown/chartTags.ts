import type { AgentMdxTagMeta } from "./types";

export interface ChartAttrs {
  kind?: "bar" | "line" | "area" | "pie";
  title?: string;
  unit?: string;
}

export const CHART_META = {
  name: "Chart",
  placement: "block",
  selfClosing: false,
  description:
    "A single-series chart rendered from Point children — bars for categories, a line or area for change over time, a pie for shares of a whole.",
  example:
    '<Chart kind="bar" title="Deploys per week" unit="deploys">\n<Point label="W27" value={4} />\n<Point label="W28" value={7} />\n<Point label="W29" value={6} />\n</Chart>',
  whenToUse:
    "When the shape of the numbers is the message — a trend over time (line or area), a comparison across categories (bar), or shares of a whole (pie). Three to twelve points read best; one number is a Stat, and precise values in bulk belong in a table. Values must be zero or positive.",
  propDescriptions: {
    kind: '"bar" (default) for categories, "line" or "area" for change over time, "pie" for shares of a whole (five slices at most; extras fold into Other).',
    title: "What is being measured — it doubles as the chart's accessible name.",
    unit: 'Short unit suffix shown with the values, like "ms" or "deploys".',
  },
} as const satisfies AgentMdxTagMeta<ChartAttrs>;

export interface PointAttrs {
  label: string;
  value: number;
}

export const POINT_META = {
  name: "Point",
  parent: "Chart",
  placement: "block",
  selfClosing: true,
  description: "One data point inside Chart.",
  example: '<Point label="W28" value={7} />',
  whenToUse: "Only directly inside Chart, one per line, in the order the axis should read.",
  propDescriptions: {
    label: "Category or time-bucket name, kept short.",
    value: "The measurement as a number in braces: value={42}. Zero or positive.",
  },
} as const satisfies AgentMdxTagMeta<PointAttrs>;
