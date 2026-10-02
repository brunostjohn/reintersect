import type { TestInfo } from "@playwright/test";
import type { AgentPerfSnapshot, LoafRecord, LoafScript } from "./types.ts";
import { writeFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { Array, Order, pipe } from "effect";

const BUDGETS_ENFORCED = process.env.PERF_ENFORCE === "1";
const BUDGET_MULTIPLIER = Number(process.env.PERF_BUDGET_MULTIPLIER ?? 1);
const SLOW_FRAME_MS = 33;
const TOP_SCRIPT_COUNT = 10;

const METRIC_NAMES = [
  "JSHeapUsedSize",
  "Nodes",
  "LayoutCount",
  "LayoutDuration",
  "RecalcStyleCount",
  "RecalcStyleDuration",
  "ScriptDuration",
  "TaskDuration",
] as const;

interface WindowedEntry {
  startTime: number;
  duration?: number;
}

interface SummaryWindow {
  from: number;
  to: number;
}

interface TopScript {
  key: string;
  invoker: string;
  count: number;
  durationMs: number;
}

interface BudgetOptions {
  label: string;
  value: number;
  budget: number;
}

interface AttachSummaryOptions {
  testInfo: TestInfo;
  scenario: string;
  summary: unknown;
}

type CdpMetrics = Readonly<Record<string, number>>;

const round = (value: number) => Math.round(value * 10) / 10;

const sumBy = <Item>(items: readonly Item[], value: (item: Item) => number) =>
  round(items.reduce((total, item) => total + value(item), 0));

const percentile = (sorted: readonly number[], share: number) => {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1));
  return round(sorted[index] ?? 0);
};

const distribution = (values: readonly number[]) => {
  const sorted = Array.sort(values, Order.number);

  return {
    count: sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: round(sorted.at(-1) ?? 0),
  };
};

export const entriesWithin = <Entry extends WindowedEntry>(
  entries: readonly Entry[],
  { from, to }: SummaryWindow,
) =>
  entries.filter(
    ({ startTime, duration }) => startTime <= to && startTime + (duration ?? 0) >= from,
  );

const scriptKey = ({ sourceFunctionName, sourceURL }: LoafScript) =>
  `${sourceFunctionName === "" ? "(anonymous)" : sourceFunctionName} ${sourceURL.split("?")[0]}`;

const BY_DURATION_DESC = Order.mapInput(
  Order.reverse(Order.number),
  (script: TopScript) => script.durationMs,
);

export const summarizeLoaf = (loaf: readonly LoafRecord[]) => ({
  count: loaf.length,
  totalDurationMs: sumBy(loaf, ({ duration }) => duration),
  totalBlockingMs: sumBy(loaf, ({ blockingDuration }) => blockingDuration),
  styleAndLayoutMs: sumBy(loaf, ({ startTime, duration, styleAndLayoutStart }) =>
    styleAndLayoutStart > 0 ? startTime + duration - styleAndLayoutStart : 0,
  ),
  topScripts: pipe(
    Array.groupBy(
      Array.flatMap(loaf, ({ scripts }) => scripts),
      scriptKey,
    ),
    (groups) => Object.entries(groups),
    Array.map(([key, scripts]) => ({
      key,
      invoker: scripts[0].invoker,
      count: scripts.length,
      durationMs: sumBy(scripts, ({ duration }) => duration),
    })),
    Array.sort(BY_DURATION_DESC),
    Array.take(TOP_SCRIPT_COUNT),
  ),
});

export const summarize = (raw: AgentPerfSnapshot) => {
  const sampled = { from: raw.startedAt, to: raw.stoppedAt };
  const longtasks = entriesWithin(raw.longtasks, sampled);
  const events = entriesWithin(raw.events, sampled);
  const virtEntries = entriesWithin(raw.virtEntries, sampled);
  const slowFrames = raw.frames.filter(({ delta }) => delta > SLOW_FRAME_MS);

  return {
    windowMs: round(sampled.to - sampled.from),
    frames: {
      ...distribution(raw.frames.map(({ delta }) => delta)),
      over33msPct: round((slowFrames.length / Math.max(1, raw.frames.length)) * 100),
    },
    loaf: summarizeLoaf(entriesWithin(raw.loaf, sampled)),
    longtask: { count: longtasks.length, totalMs: sumBy(longtasks, ({ duration }) => duration) },
    layoutShift:
      Math.round(
        entriesWithin(raw.shifts, sampled).reduce((total, { value }) => total + value, 0) * 10_000,
      ) / 10_000,
    centerSamples: raw.centerSamples,
    blankFrames: raw.blankFrames,
    placeholderFrames: raw.placeholderFrames,
    missingScrollerFrames: raw.missingScrollerFrames,
    interactions: {
      count: events.length,
      maxMs: round(Math.max(0, ...events.map(({ duration }) => duration))),
    },
    reconcile: distribution(entriesWithin(raw.reconcile, sampled).map(({ duration }) => duration)),
    virtEntries: {
      count: virtEntries.length,
      byName: Object.fromEntries(
        Object.entries(Array.groupBy(virtEntries, ({ name }) => name)).map(
          ([name, entries]) => [name, entries.length] as const,
        ),
      ),
    },
    mountedRows: raw.mountedRows,
  };
};

export const metricsDelta = (before: CdpMetrics, after: CdpMetrics) =>
  Object.fromEntries(
    METRIC_NAMES.map((name) => {
      const delta = (after[name] ?? 0) - (before[name] ?? 0);
      return name.endsWith("Duration")
        ? ([`${name}Ms`, round(delta * 1000)] as const)
        : ([name, delta] as const);
    }),
  );

export const expectWithinBudget = ({ label, value, budget }: BudgetOptions) => {
  if (!BUDGETS_ENFORCED) return;

  expect.soft(value, label).toBeLessThanOrEqual(budget * BUDGET_MULTIPLIER);
};

export const attachSummary = async ({ testInfo, scenario, summary }: AttachSummaryOptions) => {
  const name = `agent-perf-${scenario}.json`;
  const path = testInfo.outputPath(name);

  await writeFile(path, JSON.stringify(summary, null, 2));
  await testInfo.attach(name, { path, contentType: "application/json" });
};
