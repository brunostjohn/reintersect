import type { RerankOutcome } from "@reintersect/effect/services";
import type { ComposioBaseline } from "./fixtures";
import { Array, Option, Order, pipe, Record } from "effect";

export type EvalSubset = "web" | "app" | "synthetic" | "mcp";

export interface QueryOutcome {
  readonly id: string;
  readonly toolkit: string;
  readonly subset: EvalSubset;
  readonly gold: ReadonlyArray<string>;
  readonly primary: ReadonlyArray<string>;
  readonly related: ReadonlyArray<string>;
  readonly tokens: number;
  readonly latencyMs: number;
  readonly rerank: RerankOutcome;
  readonly composio: Option.Option<ComposioBaseline>;
}

const GENERAL_WEB_SEARCH_SLUGS: ReadonlyArray<string> = [
  "COMPOSIO_SEARCH_WEB",
  "COMPOSIO_SEARCH_TAVILY",
  "COMPOSIO_SEARCH_DUCK_DUCK_GO",
  "COMPOSIO_SEARCH_NEWS",
];

const WEB_SLUG_PREFIX = "COMPOSIO_SEARCH_";

export const isWebGold = (gold: ReadonlyArray<string>) =>
  Array.every(gold, (slug) => slug.startsWith(WEB_SLUG_PREFIX));

export const top1Hit = (gold: ReadonlyArray<string>, primary: ReadonlyArray<string>) =>
  Option.exists(Array.head(primary), (slug) => Array.contains(gold, slug));

export const anyHit = (gold: ReadonlyArray<string>, returned: ReadonlyArray<string>) =>
  Array.some(returned, (slug) => Array.contains(gold, slug));

export const webEquivalentTop1Hit = (gold: ReadonlyArray<string>, primary: ReadonlyArray<string>) =>
  top1Hit(gold, primary) ||
  (Array.some(gold, (slug) => Array.contains(GENERAL_WEB_SEARCH_SLUGS, slug)) &&
    Option.exists(Array.head(primary), (slug) => Array.contains(GENERAL_WEB_SEARCH_SLUGS, slug)));

export const quantile = (values: ReadonlyArray<number>, fraction: number) =>
  pipe(
    Array.sort(values, Order.number),
    (sorted) => Array.get(sorted, Math.max(0, Math.ceil(fraction * sorted.length) - 1)),
    Option.getOrElse(() => 0),
  );

const rate = (flags: ReadonlyArray<boolean>) =>
  flags.length === 0 ? 0 : Array.filter(flags, (flag) => flag).length / flags.length;

export interface SubsetSummary {
  readonly queries: number;
  readonly top1: number;
  readonly any: number;
  readonly webEquivalentTop1: number;
  readonly baselineQueries: number;
  readonly composioTop1: Option.Option<number>;
  readonly composioAny: Option.Option<number>;
  readonly oursOnBaselineTop1: Option.Option<number>;
  readonly oursOnBaselineAny: Option.Option<number>;
  readonly tokensP50: number;
  readonly tokensP90: number;
  readonly latencyP50: number;
  readonly latencyP90: number;
}

export const summarize = (outcomes: ReadonlyArray<QueryOutcome>): SubsetSummary => {
  const baselined = Array.filterMap(outcomes, (outcome) =>
    Option.map(outcome.composio, (baseline) => ({ outcome, baseline })),
  );
  const onBaseline = (measure: (entry: (typeof baselined)[number]) => boolean) =>
    Option.liftPredicate(rate(Array.map(baselined, measure)), () => baselined.length > 0);

  return {
    queries: outcomes.length,
    top1: rate(Array.map(outcomes, ({ gold, primary }) => top1Hit(gold, primary))),
    any: rate(
      Array.map(outcomes, ({ gold, primary, related }) => anyHit(gold, [...primary, ...related])),
    ),
    webEquivalentTop1: rate(
      Array.map(outcomes, ({ gold, primary }) => webEquivalentTop1Hit(gold, primary)),
    ),
    baselineQueries: baselined.length,
    composioTop1: onBaseline(({ outcome, baseline }) => top1Hit(outcome.gold, baseline.primary)),
    composioAny: onBaseline(({ outcome, baseline }) =>
      anyHit(outcome.gold, [...baseline.primary, ...baseline.related]),
    ),
    oursOnBaselineTop1: onBaseline(({ outcome }) => top1Hit(outcome.gold, outcome.primary)),
    oursOnBaselineAny: onBaseline(({ outcome }) =>
      anyHit(outcome.gold, [...outcome.primary, ...outcome.related]),
    ),
    tokensP50: quantile(
      Array.map(outcomes, ({ tokens }) => tokens),
      0.5,
    ),
    tokensP90: quantile(
      Array.map(outcomes, ({ tokens }) => tokens),
      0.9,
    ),
    latencyP50: quantile(
      Array.map(outcomes, ({ latencyMs }) => latencyMs),
      0.5,
    ),
    latencyP90: quantile(
      Array.map(outcomes, ({ latencyMs }) => latencyMs),
      0.9,
    ),
  };
};

export const summarizeByToolkit = (outcomes: ReadonlyArray<QueryOutcome>) =>
  pipe(
    Array.groupBy(outcomes, (outcome) => outcome.toolkit),
    Record.map(summarize),
  );
