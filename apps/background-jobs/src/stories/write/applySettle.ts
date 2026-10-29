import type { StoryWriteOrigin } from "@reintersect/story-doc";
import type { StoryOpDropped, StoryOpPlan } from "#stories/write/applyTypes";
import type { StoryOpKind } from "#stories/write/contract";
import type { SettledPlan } from "#stories/write/settle";
import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, Effect, HashSet, Option, Order } from "effect";
import { settlePlans } from "#stories/write/settle";
import { budgetProblems } from "#stories/write/validate/budgets";
import { settleBudgets } from "#stories/write/validate/index";

const FREEING_KINDS: ReadonlyArray<StoryOpKind> = ["FoldHistory", "DeleteBlock"];

const BY_INDEX = Order.mapInput(Order.number, ({ index }: StoryOpAt) => index);

const BY_PLAN_INDEX = Order.mapInput(Order.number, ({ plan }: SettledPlan) => plan.index);

const atOf = ({ index, op }: StoryOpPlan): StoryOpAt => ({ index, op });

const droppedOf = ({ index, op }: StoryOpPlan): StoryOpDropped => ({
  index,
  op,
  reason: "budgetAfterDrops",
});

const blamedIn = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  HashSet.fromIterable(
    Array.filterMap(budgetProblems(ctx, ops), ({ opIndex }) => Option.fromNullable(opIndex)),
  );

export interface SettlePlanBudgetsOptions {
  readonly ctx: StoryPassContext;
  readonly plans: ReadonlyArray<StoryOpPlan>;
}

export const settlePlanBudgets = ({ ctx, plans }: SettlePlanBudgetsOptions) => {
  const kept = HashSet.fromIterable(
    Array.map(settleBudgets(ctx, Array.map(plans, atOf)), ({ index }) => index),
  );
  const [over, within] = Array.partition(plans, ({ index }) => HashSet.has(kept, index));

  return { plans: within, dropped: Array.map(over, droppedOf) };
};

const dependentIndexes = (ctx: StoryPassContext, plans: ReadonlyArray<StoryOpPlan>) => {
  const [rest, freeing] = Array.partition(Array.map(plans, atOf), ({ op }) =>
    Array.contains(FREEING_KINDS, op.kind),
  );

  return Array.isEmptyReadonlyArray(freeing) ? HashSet.empty<number>() : blamedIn(ctx, rest);
};

interface SettleDependentsOptions {
  readonly ctx: StoryPassContext;
  readonly landed: ReadonlyArray<StoryOpAt>;
  readonly deferred: ReadonlyArray<StoryOpAt>;
}

const settleDependents = ({
  ctx,
  landed,
  deferred,
}: SettleDependentsOptions): ReadonlyArray<StoryOpAt> => {
  const blamed = blamedIn(ctx, Array.sort([...landed, ...deferred], BY_INDEX));
  const kept = Array.filter(deferred, ({ index }) => !HashSet.has(blamed, index));

  return kept.length === deferred.length
    ? deferred
    : settleDependents({ ctx, landed, deferred: kept });
};

export interface SettleInStagesOptions {
  readonly ctx: StoryPassContext;
  readonly plans: ReadonlyArray<StoryOpPlan>;
  readonly origin: StoryWriteOrigin;
}

export const settleInStages = Effect.fn("stories.write.settleStages")(function* ({
  ctx,
  plans,
  origin,
}: SettleInStagesOptions) {
  const later = dependentIndexes(ctx, plans);
  const [first, deferred] = Array.partition(plans, ({ index }) => HashSet.has(later, index));

  const settledFirst = yield* settlePlans({ plans: first, origin, storyId: ctx.storyId });

  const landed = Array.filterMap(settledFirst, ({ plan, status, cleanupConflicted }) =>
    Option.liftPredicate(atOf(plan), () => status === "applied" && !cleanupConflicted),
  );
  const kept = HashSet.fromIterable(
    Array.map(
      settleDependents({ ctx, landed, deferred: Array.map(deferred, atOf) }),
      ({ index }) => index,
    ),
  );
  const [unsettled, ready] = Array.partition(deferred, ({ index }) => HashSet.has(kept, index));

  const settledThen = yield* settlePlans({
    plans: ready,
    origin: { ...origin, writeId: `${origin.writeId}:then` },
    storyId: ctx.storyId,
  });

  yield* Effect.annotateCurrentSpan({
    "stories.write.deferred_ops": deferred.length,
    "stories.write.deferred_dropped": unsettled.length,
  });

  return {
    settled: Array.sort([...settledFirst, ...settledThen], BY_PLAN_INDEX),
    dropped: Array.map(unsettled, droppedOf),
  };
});
