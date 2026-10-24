import type { Option } from "effect";

export const LANE_SUITES = ["ambient", "overlap"] as const;

export type LaneSuite = (typeof LANE_SUITES)[number];

export interface LaneRunOptions {
  readonly allowPaid: boolean;
  readonly out: Option.Option<string>;
}

export interface LaneRescoreOptions {
  readonly artifact: string;
}

export type LaneCommand =
  | { readonly _tag: "laneDryRun"; readonly suite: LaneSuite }
  | { readonly _tag: "laneRun"; readonly suite: LaneSuite; readonly options: LaneRunOptions }
  | {
      readonly _tag: "laneRescore";
      readonly suite: LaneSuite;
      readonly options: LaneRescoreOptions;
    };

export interface Confusion {
  readonly tp: number;
  readonly fp: number;
  readonly fn: number;
  readonly tn: number;
}

export interface Judged {
  readonly expected: boolean;
  readonly predicted: boolean;
}
