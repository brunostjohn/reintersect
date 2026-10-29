import type {
  StoryAgentOp,
  StoryOpResult,
  StoryRejectReason,
  StoryWriteOrigin,
} from "@reintersect/story-doc";
import type { StoryAppliedResult, StoryOpDropped, StoryOpPlan } from "#stories/write/applyTypes";
import { Array, Effect, HashSet, Option } from "effect";
import { StoryCollabClient } from "#stories/collab/client";

const CONFLICT_REASONS: ReadonlyArray<StoryRejectReason> = ["blockChanged", "blockProtected"];

interface PlannedOp {
  readonly index: number;
  readonly op: StoryAgentOp;
}

interface StepsWritten {
  readonly planned: ReadonlyArray<PlannedOp>;
  readonly results: ReadonlyArray<StoryOpResult>;
}

const NOTHING_WRITTEN: StepsWritten = { planned: [], results: [] };

interface WriteStepsOptions {
  readonly storyId: string;
  readonly origin: StoryWriteOrigin;
  readonly steps: ReadonlyArray<{
    readonly index: number;
    readonly ops: ReadonlyArray<StoryAgentOp>;
  }>;
}

const writeSteps = Effect.fn("stories.write.applySteps")(function* ({
  storyId,
  origin,
  steps,
}: WriteStepsOptions) {
  const collab = yield* StoryCollabClient;

  const planned = Array.flatMap(steps, ({ index, ops }) => Array.map(ops, (op) => ({ index, op })));

  return yield* Array.match(planned, {
    onEmpty: () => Effect.succeed(NOTHING_WRITTEN),
    onNonEmpty: (ops) =>
      Effect.map(
        collab.write({
          storyId,
          request: { origin, ops: Array.map(ops, ({ op }) => op), durability: "persisted" },
        }),
        ({ results }) => ({ planned: ops, results }),
      ),
  });
});

const resultsFor = ({ planned, results }: StepsWritten, index: number) =>
  Array.filter(results, ({ opIndex }) =>
    Option.exists(Array.get(planned, opIndex), (entry) => entry.index === index),
  );

const appliedOf = (results: ReadonlyArray<StoryOpResult>) =>
  Array.filterMap(results, (result) =>
    result._tag === "applied" ? Option.some<StoryAppliedResult>(result) : Option.none(),
  );

const statusOf = (expected: number, results: ReadonlyArray<StoryOpResult>) => {
  const rejected = Array.filterMap(results, (result) =>
    result._tag === "rejected" ? Option.some(result.reason) : Option.none(),
  );

  if (results.length === expected && Array.isEmptyReadonlyArray(rejected)) return "applied";

  return Array.some(rejected, (reason) => Array.contains(CONFLICT_REASONS, reason))
    ? "conflict"
    : "rejected";
};

export interface SettledPlan {
  readonly plan: StoryOpPlan;
  readonly status: ReturnType<typeof statusOf>;
  readonly cleanupConflicted: boolean;
  readonly results: ReadonlyArray<StoryAppliedResult>;
}

interface SettleOptions {
  readonly plans: ReadonlyArray<StoryOpPlan>;
  readonly origin: StoryWriteOrigin;
  readonly storyId: string;
}

export const settlePlans = Effect.fn("stories.write.settle")(function* ({
  plans,
  origin,
  storyId,
}: SettleOptions) {
  const primary = yield* writeSteps({
    storyId,
    origin,
    steps: Array.map(plans, ({ index, primary: ops }) => ({ index, ops })),
  });
  const statuses = Array.map(plans, (plan) => ({
    plan,
    first: resultsFor(primary, plan.index),
  }));
  const cleaning = Array.filter(
    statuses,
    ({ plan, first }) =>
      statusOf(plan.primary.length, first) === "applied" &&
      Array.isNonEmptyReadonlyArray(plan.cleanup),
  );
  const cleanup = yield* writeSteps({
    storyId,
    origin: { ...origin, writeId: `${origin.writeId}:cleanup` },
    steps: Array.map(cleaning, ({ plan }) => ({ index: plan.index, ops: plan.cleanup })),
  }).pipe(
    Effect.asSome,
    Effect.catchTag("StoryCollabUnavailableError", () =>
      Effect.succeed(Option.none<StepsWritten>()),
    ),
  );
  const cleaned = HashSet.fromIterable(Array.map(cleaning, ({ plan }) => plan.index));

  return Array.map(statuses, ({ plan, first }): SettledPlan => {
    const second = Option.match(cleanup, {
      onNone: () => Array.empty<StoryOpResult>(),
      onSome: (written) => resultsFor(written, plan.index),
    });
    const cleanupStatus = Option.match(cleanup, {
      onNone: () => "conflict" as const,
      onSome: () => statusOf(plan.cleanup.length, second),
    });

    return {
      plan,
      status: statusOf(plan.primary.length, first),
      cleanupConflicted: HashSet.has(cleaned, plan.index) && cleanupStatus === "conflict",
      results: appliedOf([...first, ...second]),
    };
  });
});

export const dropOf = ({ plan, status }: SettledPlan) =>
  Option.map(
    Option.liftPredicate(status, (each) => each !== "applied"),
    (reason): StoryOpDropped => ({
      index: plan.index,
      op: plan.op,
      reason: reason === "conflict" ? "conflict" : "rejected",
    }),
  );
