import { Array, pipe } from "effect";
import { BLOCK_UI_SPACING_PX } from "./spacing.ts";

export interface MetricColumnsOptions {
  readonly count: number;
  readonly width: number;
}

export interface MetricColumnBreakpoint {
  readonly minWidth: number;
  readonly columns: number;
}

export const METRIC_TILE_MIN_PX = 128;

export const METRIC_GAP_PX = BLOCK_UI_SPACING_PX.tight;

const balancedColumns = (count: number, fit: number) => {
  const tiles = Math.max(1, count);

  return Math.ceil(tiles / Math.ceil(tiles / Math.min(fit, tiles)));
};

const fitWidth = (fit: number) => fit * (METRIC_TILE_MIN_PX + METRIC_GAP_PX) - METRIC_GAP_PX;

export const metricColumns = ({ count, width }: MetricColumnsOptions) =>
  balancedColumns(
    count,
    Math.max(1, Math.floor((width + METRIC_GAP_PX) / (METRIC_TILE_MIN_PX + METRIC_GAP_PX))),
  );

export const metricColumnBreakpoints = (count: number) =>
  pipe(
    Array.range(1, Math.max(1, count)),
    Array.map(
      (fit): MetricColumnBreakpoint => ({
        minWidth: fit === 1 ? 0 : fitWidth(fit),
        columns: balancedColumns(count, fit),
      }),
    ),
    Array.dedupeAdjacentWith((left, right) => left.columns === right.columns),
  );
