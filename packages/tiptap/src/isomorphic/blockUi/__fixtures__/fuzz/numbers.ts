import type { FuzzRun } from "./run.ts";
import { type NumberFormat, NumberFormatSchema } from "#isomorphic/blockUi/attrs/index.ts";
import { compact, maybe, UNIT } from "./attrsShared.ts";

const UNITS = ["jobs", "users", "req/s", "ms", "runs", "seats", "tickets"];
const CURRENCIES = ["USD", "EUR", "GBP", "JPY"];
const CHAOS_CURRENCIES = ["USD", "JPY", "BHD", "CLF", "XXX", "ZZZ"];

const REALISTIC_FORMATS: ReadonlyArray<readonly [NumberFormat | undefined, number]> = [
  [undefined, 3],
  ["number", 2],
  ["percent", 2],
  ["currency", 1.5],
  ["duration", 1],
  ["bytes", 0.8],
];

export interface NumberDisplayDraft {
  readonly format: NumberFormat | undefined;
  readonly unit: string | undefined;
  readonly currency: string | undefined;
}

const realisticValue: { readonly [Format in NumberFormat]: (run: FuzzRun) => number } = {
  number: (run) => run.rng.int(0, 10 ** run.rng.int(1, 5)),
  percent: (run) => Math.round(run.rng.next() * 1000) / 1000,
  currency: (run) => Math.round(run.rng.next() * 10 ** run.rng.int(2, 6) * 100) / 100,
  duration: (run) => run.rng.int(400, 4 * 3_600_000),
  bytes: (run) => run.rng.int(1000, 50_000_000_000),
};

const unitFor = (run: FuzzRun, format: NumberFormat | undefined) =>
  format === undefined || format === "number"
    ? maybe(run, 0.4, () => (run.chaos ? run.text.chaos(UNIT) : run.rng.pick(UNITS)))
    : undefined;

export const numberDisplay = (run: FuzzRun): NumberDisplayDraft => {
  const format = run.chaos
    ? run.rng.pick([undefined, ...NumberFormatSchema.literals])
    : run.rng.weighted(REALISTIC_FORMATS);

  return {
    format,
    unit: unitFor(run, format),
    currency:
      format === "currency" ? run.rng.pick(run.chaos ? CHAOS_CURRENCIES : CURRENCIES) : undefined,
  };
};

export const numberFor = (run: FuzzRun, format: NumberFormat | undefined, min?: number) =>
  run.chaos ? run.text.number(min) : realisticValue[format ?? "number"](run);

const signed = (run: FuzzRun, value: number) => (run.rng.chance(0.5) ? value : -value);

const realisticDelta = (run: FuzzRun, format: NumberFormat | undefined) =>
  format === "percent" || run.rng.chance(0.6)
    ? {
        value: signed(run, Math.round(run.rng.next() * 300) / 1000),
        percent: format === "percent" ? undefined : true,
      }
    : { value: signed(run, Math.round(numberFor(run, format) * 0.2)) };

export const metricDelta = (run: FuzzRun, format: NumberFormat | undefined) =>
  compact({
    ...(run.chaos
      ? {
          value: run.text.number(),
          percent: maybe(run, 0.4, () => run.rng.chance(0.5)),
        }
      : realisticDelta(run, format)),
    goodWhen: maybe(run, 0.7, () => run.rng.pick(["up", "down"] as const)),
  });
