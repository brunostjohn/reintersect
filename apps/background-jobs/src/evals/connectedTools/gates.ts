import type { SubsetSummary } from "./metrics";
import { Option, Schema } from "effect";

export const WEB_TOP1_GATE = 0.95;

export const TOKENS_P50_GATE = 1500;

export const TOKENS_P90_GATE = 4000;

export const COMPOSIO_SEARCH_LATENCY_P50_MS = 2700;

const COMPOSIO_LATENCY_SOURCE = "Composio search p50 measured in PostHog";

export interface EvalGate {
  readonly name: string;
  readonly passed: boolean;
  readonly detail: string;
}

export class ConnectedToolsEvalGateError extends Schema.TaggedError<ConnectedToolsEvalGateError>()(
  "ConnectedToolsEvalGateError",
  { failed: Schema.Array(Schema.String) },
) {}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

interface BaselineGateOptions {
  readonly label: string;
  readonly summary: SubsetSummary;
}

const baselineGates = ({ label, summary }: BaselineGateOptions): ReadonlyArray<EvalGate> =>
  Option.match(
    Option.all({
      oursTop1: summary.oursOnBaselineTop1,
      oursAny: summary.oursOnBaselineAny,
      composioTop1: summary.composioTop1,
      composioAny: summary.composioAny,
    }),
    {
      onNone: () => [
        { name: `${label} has a Composio baseline`, passed: false, detail: "no baseline queries" },
      ],
      onSome: ({ oursTop1, oursAny, composioTop1, composioAny }) => [
        {
          name: `${label} top-1 ≥ Composio`,
          passed: oursTop1 >= composioTop1,
          detail: `${percent(oursTop1)} vs ${percent(composioTop1)} on ${summary.baselineQueries} queries`,
        },
        {
          name: `${label} any-hit ≥ Composio`,
          passed: oursAny >= composioAny,
          detail: `${percent(oursAny)} vs ${percent(composioAny)} on ${summary.baselineQueries} queries`,
        },
      ],
    },
  );

export interface EvaluateGatesOptions {
  readonly web: Option.Option<SubsetSummary>;
  readonly app: Option.Option<SubsetSummary>;
  readonly synthetic: Option.Option<SubsetSummary>;
  readonly all: SubsetSummary;
}

export const evaluateGates = ({ web, app, synthetic, all }: EvaluateGatesOptions) => [
  ...Option.match(web, {
    onNone: () => [],
    onSome: (summary): ReadonlyArray<EvalGate> => [
      {
        name: `real web top-1 (web-equivalent) ≥ ${WEB_TOP1_GATE}`,
        passed: summary.webEquivalentTop1 >= WEB_TOP1_GATE,
        detail: `${percent(summary.webEquivalentTop1)} on ${summary.queries} queries (strict ${percent(summary.top1)})`,
      },
    ],
  }),
  ...Option.match(app, {
    onNone: () => [],
    onSome: (summary) => baselineGates({ label: "real app", summary }),
  }),
  ...Option.match(synthetic, {
    onNone: () => [],
    onSome: (summary) => baselineGates({ label: "synthetic app", summary }),
  }),
  {
    name: `output tokens p50 ≤ ${TOKENS_P50_GATE}`,
    passed: all.tokensP50 <= TOKENS_P50_GATE,
    detail: `${all.tokensP50}`,
  },
  {
    name: `output tokens p90 ≤ ${TOKENS_P90_GATE}`,
    passed: all.tokensP90 <= TOKENS_P90_GATE,
    detail: `${all.tokensP90}`,
  },
  {
    name: `latency p50 ≤ Composio's measured p50 (${COMPOSIO_SEARCH_LATENCY_P50_MS.toLocaleString("en-US")} ms)`,
    passed: all.latencyP50 <= COMPOSIO_SEARCH_LATENCY_P50_MS,
    detail: `${all.latencyP50} ms (p90 ${all.latencyP90} ms) vs ${COMPOSIO_SEARCH_LATENCY_P50_MS} ms, the ${COMPOSIO_LATENCY_SOURCE}`,
  },
];
