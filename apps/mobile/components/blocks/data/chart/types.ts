import type { ChartAttrs, NumberDisplay } from "@reintersect/tiptap/isomorphic/blockUi";
import type { ChartSeriesIdentity, ChartSlot } from "@reintersect/tiptap/isomorphic/blockUiView";

export type ChartColorOf = (slot: ChartSlot) => string;

export interface PlotProps {
  readonly attrs: Pick<ChartAttrs, "kind" | "series">;
  readonly display: NumberDisplay;
  readonly width: number;
  readonly colorOf: ChartColorOf;
}

export interface PlotFrame {
  readonly xOf: (index: number) => number;
  readonly yOf: (value: number) => number;
  readonly baseline: number;
  readonly barWidth: number;
}

export interface SeriesStyle {
  readonly color: string;
  readonly identity: ChartSeriesIdentity;
}
