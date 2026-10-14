import type { SimulationPass } from "@reintersect/chat-structuring/simulate";
import type { AssignPipeline } from "#evals/structuring/types";
import { Array, Option, Record, Ref } from "effect";
import { latencySummary } from "#evals/structuring/shadowReportLabels";

export interface MeteredCall {
  readonly pipeline: AssignPipeline;
  readonly pass: SimulationPass;
  readonly targets: number;
  readonly costUsd: Option.Option<number>;
  readonly latencyMs: Option.Option<number>;
  readonly failure: Option.Option<string>;
  readonly fallback: Option.Option<string>;
}

export type CallMeter = Ref.Ref<ReadonlyArray<MeteredCall>>;

export const makeCallMeter = Ref.make<ReadonlyArray<MeteredCall>>([]);

export const recordCall = (meter: CallMeter, call: MeteredCall) =>
  Ref.update(meter, Array.append(call));

const countBy = (calls: ReadonlyArray<MeteredCall>, key: (call: MeteredCall) => string) =>
  Record.map(Array.groupBy(calls, key), (group) => group.length);

export const meterSummary = (calls: ReadonlyArray<MeteredCall>) => {
  const failed = Array.filter(calls, ({ failure }) => Option.isSome(failure));
  const answered = Array.filter(calls, ({ failure }) => Option.isNone(failure));

  return {
    calls: calls.length,
    targets: Array.reduce(calls, 0, (sum, { targets }) => sum + targets),
    byPass: countBy(calls, ({ pass }) => pass),
    failed: failed.length,
    failures: countBy(failed, ({ failure }) => Option.getOrElse(failure, () => "unknown")),
    unpriced: Array.filter(answered, ({ costUsd }) => Option.isNone(costUsd)).length,
    fallbacks: Array.filter(calls, ({ fallback }) => Option.isSome(fallback)).length,
    costUsd: Array.reduce(answered, 0, (sum, { costUsd }) =>
      Option.match(costUsd, { onNone: () => sum, onSome: (usd) => sum + usd }),
    ),
    latency: latencySummary(Array.filterMap(answered, ({ latencyMs }) => latencyMs)),
  };
};

export type MeterSummary = ReturnType<typeof meterSummary>;
