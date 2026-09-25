import { m } from "@reintersect/copy/messages";
import { numberAttr, stringAttr } from "$lib/components/agents/mdx/attrs";

export interface ChartPoint {
  label: string;
  value: number;
}

export const CHART_KINDS = ["bar", "line", "area", "pie"] as const;
const MAX_POINTS = 24;
const MAX_SLICES = 5;
export const LABELED_POINTS_MAX = 8;
const AXIS_LABELS_MAX = 8;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const sliceColor = (index: number) => `var(--chart-${index + 1})`;

export const chartPointsFrom = (tokens: readonly unknown[] | undefined) =>
  (tokens ?? [])
    .flatMap((child): ChartPoint[] => {
      if (!isRecord(child) || child.type !== "mdx" || child.tagName !== "Point") return [];

      const pointAttributes = isRecord(child.attributes) ? child.attributes : {};
      const label = stringAttr(pointAttributes.label) ?? "";
      const value = numberAttr(pointAttributes.value);

      return label.length === 0 || value === undefined || value < 0 ? [] : [{ label, value }];
    })
    .slice(0, MAX_POINTS);

export const chartSlicesFrom = (points: readonly ChartPoint[]) => {
  const named =
    points.length <= MAX_SLICES
      ? points
      : [
          ...points.slice(0, MAX_SLICES - 1),
          {
            label: m.agents_mdx_chart_other(),
            value: points.slice(MAX_SLICES - 1).reduce((sum, point) => sum + point.value, 0),
          },
        ];

  return named.map((point, index) => ({ ...point, color: sliceColor(index) }));
};

export const chartBandPadding = (count: number) => {
  if (count <= 2) return 0.6;
  if (count <= 4) return 0.4;

  return 0.25;
};

export const chartAxisTicks = (points: readonly ChartPoint[]) => {
  if (points.length <= AXIS_LABELS_MAX) return undefined;

  const stride = Math.ceil(points.length / AXIS_LABELS_MAX);

  return points.filter((_, index) => index % stride === 0).map((point) => point.label);
};
