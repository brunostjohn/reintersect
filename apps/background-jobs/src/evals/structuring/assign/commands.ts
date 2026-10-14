import type { AssignCorpus } from "#evals/structuring/assign/offline";
import type { AssignRoutes, PaidPipeline, RulesPlacer } from "#evals/structuring/assign/pipelines";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { AssignRunOptions } from "#evals/structuring/types";
import { simulate } from "@reintersect/chat-structuring/simulate";
import { Array, Console, Effect, Option, Ref } from "effect";
import { makeCallMeter } from "#evals/structuring/assign/meter";
import { meteredSpec, plannedSpec } from "#evals/structuring/assign/modelCalls";
import { loadAssignCorpus } from "#evals/structuring/assign/offline";
import {
  frontierPipeline,
  loadAssignRoutes,
  offlineCascadeSpec,
  tierTwoPipeline,
} from "#evals/structuring/assign/pipelines";
import { runAssign } from "#evals/structuring/assign/run";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";

export const isPaidAssign = ({
  pipeline,
  offline,
}: Pick<AssignRunOptions, "pipeline" | "offline">) => pipeline !== "cascade" || !offline;

const paidPipelines = (options: AssignRunOptions, routes: AssignRoutes, tiers: RulesPlacer) => [
  ...(options.pipeline === "cascade" ? [] : [frontierPipeline(routes)]),
  ...(options.pipeline === "frontier" || options.offline ? [] : [tierTwoPipeline(routes, tiers)]),
];

const offlineSpecs = (options: AssignRunOptions, tiers: RulesPlacer) =>
  options.pipeline !== "frontier" && options.offline ? [offlineCascadeSpec(tiers)] : [];

interface PlanOptions {
  readonly corpus: AssignCorpus;
  readonly pipelines: ReadonlyArray<PaidPipeline>;
}

export const planAssignCalls = Effect.fn("evals.structuring.assign.plan")(function* ({
  corpus,
  pipelines,
}: PlanOptions) {
  const calls = yield* Ref.make<ReadonlyArray<PlannedCall>>([]);

  yield* Effect.forEach(
    pipelines,
    (pipeline) => {
      const spec = plannedSpec({ pipeline, tiers: corpus.tiers, calls });

      return Effect.forEach(
        corpus.scripts,
        (script) =>
          simulate({
            script,
            place: spec.placerFor(script),
            retrieve: corpus.retrieve,
            config: spec.config,
          }),
        { discard: true },
      );
    },
    { discard: true },
  );

  return yield* Ref.get(calls);
});

const gateAssign = Effect.fn("evals.structuring.assign.gate")(function* (
  options: AssignRunOptions,
) {
  const corpus = yield* loadAssignCorpus(options);
  const routes = yield* loadAssignRoutes;

  const pipelines = paidPipelines(options, routes, corpus.tiers);
  const calls = yield* planAssignCalls({ corpus, pipelines });

  yield* Console.log(
    `dry run of ${corpus.scripts.length} ${options.corpus} scripts with the offline cascade standing in for the model: ${calls.length} assign calls; each invalid answer adds one repair call`,
  );
  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });

  return { corpus, pipelines };
});

export const estimateAssign = (options: AssignRunOptions) =>
  Effect.asVoid(gateAssign({ ...options, allowPaid: false }));

export const runOfflineAssign = Effect.fn("evals.structuring.assign.offline")(function* (
  options: AssignRunOptions,
) {
  const corpus = yield* loadAssignCorpus(options);

  return yield* runAssign({
    options,
    corpus,
    specs: [offlineCascadeSpec(corpus.tiers)],
    meter: Option.none(),
  });
});

export const runPaidAssign = Effect.fn("evals.structuring.assign.paid")(function* (
  options: AssignRunOptions,
) {
  const { corpus, pipelines } = yield* gateAssign(options);
  const meter = yield* makeCallMeter;

  const [first, ...rest] = Array.map(pipelines, (pipeline) => meteredSpec(pipeline, meter));

  if (first === undefined) return yield* runOfflineAssign(options);

  return yield* runAssign({
    options,
    corpus,
    specs: [first, ...rest, ...offlineSpecs(options, corpus.tiers)],
    meter: Option.some(meter),
  });
});
