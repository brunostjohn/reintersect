import type { Data, Option } from "effect";

export type TargetName = "preview" | "local";

export type ReiTimingName = "rei-auth" | "rei-upstream" | "rei-app";

export type VerdictMetric = "navigationMs" | "readyMs";

export interface BenchTarget {
  readonly name: TargetName;
  readonly url: URL;
  readonly storage: Option.Option<string>;
}

export type NetworkEvent = Data.TaggedEnum<{
  Request: {
    readonly requestId: string;
    readonly url: string;
    readonly parentUrl: Option.Option<string>;
  };
  Response: {
    readonly requestId: string;
    readonly fromCache: boolean;
    readonly serverTiming: Option.Option<string>;
  };
  ServedFromCache: { readonly requestId: string };
  Finished: { readonly requestId: string; readonly encodedDataLength: number };
}>;

export interface ServerTimingTotals {
  readonly durationMs: Readonly<Record<ReiTimingName, number>>;
  readonly authByDesc: Readonly<Record<string, number>>;
}

export interface NetworkSummary {
  readonly requests: number;
  readonly bytes: number;
  readonly fromCache: number;
  readonly depth: number;
  readonly serverTiming: ServerTimingTotals;
}

export interface PageTimings {
  readonly navigationMs: number | null;
  readonly fcpMs: number | null;
}

export interface LoadMetrics extends PageTimings, NetworkSummary {
  readonly readyMs: number | null;
  readonly wallMs: number;
}

export interface RunResult {
  readonly run: number;
  readonly har: string;
  readonly cold: LoadMetrics;
  readonly warm: LoadMetrics;
}

export interface TargetResult {
  readonly name: TargetName;
  readonly url: string;
  readonly runs: ReadonlyArray<RunResult>;
}

export interface MetricStats {
  readonly p50: number | null;
  readonly p90: number | null;
}

export interface TargetSummary {
  readonly name: TargetName;
  readonly url: string;
  readonly runs: number;
  readonly cold: Readonly<Record<string, MetricStats>>;
  readonly warm: Readonly<Record<string, MetricStats>>;
}

export interface Verdict {
  readonly metric: VerdictMetric;
  readonly coldPreviewMs: number | null;
  readonly coldLocalMs: number | null;
  readonly coldPass: boolean | null;
  readonly warmPreviewMs: number | null;
  readonly warmPass: boolean | null;
}
