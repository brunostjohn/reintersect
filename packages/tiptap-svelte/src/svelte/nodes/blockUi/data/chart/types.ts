import type { ChartSeriesIdentity } from "@reintersect/tiptap/isomorphic/blockUiView";

export interface PlotFrame {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly band: number;
  readonly baseline: number;
  readonly x: (index: number) => number;
  readonly y: (value: number) => number;
}

export interface ChartEntry {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly identity: ChartSeriesIdentity;
}

export type LegendMark = "line" | "bar" | "slice";

export interface LegendEntry {
  readonly label: string;
  readonly color: string;
  readonly identity?: ChartSeriesIdentity | undefined;
  readonly value?: string | undefined;
  readonly share?: string | undefined;
}
