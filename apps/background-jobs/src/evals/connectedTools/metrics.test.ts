import type { QueryOutcome } from "#evals/connectedTools/metrics";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Order, Record } from "effect";
import { evaluateGates } from "#evals/connectedTools/gates";
import {
  isWebGold,
  quantile,
  summarize,
  summarizeByToolkit,
  top1Hit,
  webEquivalentTop1Hit,
} from "#evals/connectedTools/metrics";

const outcome = (overrides: Partial<QueryOutcome>): QueryOutcome => ({
  id: "q",
  toolkit: "linear",
  subset: "app",
  gold: ["LINEAR_GET_LINEAR_ISSUE"],
  primary: ["LINEAR_GET_LINEAR_ISSUE"],
  related: [],
  tokens: 900,
  latencyMs: 400,
  rerank: "off",
  composio: Option.none(),
  ...overrides,
});

describe("connected tools eval metrics", () => {
  it("scores top-1, any-hit and the web-equivalent top-1", () => {
    expect(top1Hit(["A"], ["A", "B"])).toBe(true);
    expect(top1Hit(["B"], ["A", "B"])).toBe(false);
    expect(webEquivalentTop1Hit(["COMPOSIO_SEARCH_TAVILY"], ["COMPOSIO_SEARCH_WEB"])).toBe(true);
    expect(
      webEquivalentTop1Hit(["COMPOSIO_SEARCH_FETCH_URL_CONTENT"], ["COMPOSIO_SEARCH_WEB"]),
    ).toBe(false);
    expect(isWebGold(["COMPOSIO_SEARCH_WEB", "COMPOSIO_SEARCH_NEWS"])).toBe(true);
    expect(isWebGold(["COMPOSIO_SEARCH_WEB", "LINEAR_SEARCH_ISSUES"])).toBe(false);
  });

  it("takes nearest-rank quantiles", () => {
    expect(quantile([5, 1, 3, 2, 4], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9);
    expect(quantile([], 0.5)).toBe(0);
  });

  it("compares with Composio only on queries that carry its baseline", () => {
    const summary = summarize([
      outcome({
        composio: Option.some({
          primary: ["LINEAR_SEARCH_ISSUES"],
          related: ["LINEAR_GET_LINEAR_ISSUE"],
        }),
      }),
      outcome({ id: "q2", primary: ["X"], composio: Option.none() }),
    ]);

    expect(summary.top1).toBe(0.5);
    expect(summary.baselineQueries).toBe(1);
    expect(summary.oursOnBaselineTop1).toEqual(Option.some(1));
    expect(summary.composioTop1).toEqual(Option.some(0));
    expect(summary.composioAny).toEqual(Option.some(1));
  });

  it("breaks the results down per toolkit", () => {
    const byToolkit = summarizeByToolkit([
      outcome({}),
      outcome({ id: "q2", toolkit: "sentry", gold: ["SENTRY_X"], primary: ["SENTRY_Y"] }),
    ]);

    expect(Array.sort(Record.keys(byToolkit), Order.string)).toEqual(["linear", "sentry"]);
    expect(byToolkit.sentry?.top1).toBe(0);
  });
});

describe("connected tools eval gates", () => {
  it("fails the app gate when ours trails Composio and passes the budgets", () => {
    const app = summarize([
      outcome({
        primary: ["WRONG"],
        related: ["LINEAR_GET_LINEAR_ISSUE"],
        composio: Option.some({ primary: ["LINEAR_GET_LINEAR_ISSUE"], related: [] }),
      }),
    ]);
    const web = summarize([
      outcome({ subset: "web", gold: ["COMPOSIO_SEARCH_WEB"], primary: ["COMPOSIO_SEARCH_WEB"] }),
    ]);
    const gates = evaluateGates({
      web: Option.some(web),
      app: Option.some(app),
      synthetic: Option.none(),
      all: summarize([outcome({})]),
    });
    const verdicts = Array.map(gates, ({ name, passed }) => [name, passed]);

    expect(verdicts).toContainEqual(["real web top-1 (web-equivalent) ≥ 0.95", true]);
    expect(verdicts).toContainEqual(["real app top-1 ≥ Composio", false]);
    expect(verdicts).toContainEqual(["real app any-hit ≥ Composio", true]);
    expect(verdicts).toContainEqual(["output tokens p50 ≤ 1500", true]);
    expect(verdicts).toContainEqual(["latency p50 ≤ Composio's measured p50 (2,700 ms)", true]);
  });
});
