import type { SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  StoryAddSourceArgsSchema,
  StorySourceIdArgsSchema,
  storyClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option } from "effect";
import { recordStoryLabels } from "#mutations/server/stories/labels";
import { StoryScheduler } from "#mutations/server/stories/scheduler";
import { refreshSourceGate } from "#mutations/server/stories/sourceGate";
import { defineServerEffectMutator } from "#zero/effect/server";

interface SourceRowOptions {
  readonly ctx: SessionCtx;
  readonly sourceId: string;
}

const sourceRow = Effect.fn("stories.sources.row")(function* ({ ctx, sourceId }: SourceRowOptions) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      builder.storySource.where("id", "=", sourceId).where("organizationId", "=", ctx.orgId).one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
});

const derivedDecisionSources = builder.storySource
  .where("kind", "=", "decision")
  .where("assignedRule", "=", "derived")
  .where("state", "=", "active");

interface RetireDerivedDecisionsOptions {
  readonly ctx: SessionCtx;
  readonly sourceIds: ReadonlyArray<string>;
}

const retireDerivedDecisions = Effect.fn("stories.sources.retireDerivedDecisions")(function* ({
  ctx,
  sourceIds,
}: RetireDerivedDecisionsOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;

  yield* Effect.forEach(
    sourceIds,
    (id) =>
      tx.mutate.storySource.update({
        id,
        state: "gone",
        stateChangedAt: now,
        stateChangedByMemberId: ctx.memberId,
        updatedAt: now,
      }),
    { discard: true },
  );

  return sourceIds.length;
});

interface HeldDecisionsOptions {
  readonly ctx: SessionCtx;
  readonly storyId: string;
  readonly postId: string;
}

const retireDecisionsHeldBy = Effect.fn("stories.sources.retireDecisionsHeldBy")(function* ({
  ctx,
  storyId,
  postId,
}: HeldDecisionsOptions) {
  const tx = yield* TransactionService;

  const held = yield* tx.run(
    derivedDecisionSources
      .where("storyId", "=", storyId)
      .whereExists("decision", (decision) => decision.where("postId", "=", postId)),
  );

  return yield* retireDerivedDecisions({ ctx, sourceIds: Array.map(held, ({ id }) => id) });
});

interface RemovedDecisionOptions {
  readonly ctx: SessionCtx;
  readonly decisionId: string;
}

export const retireRemovedDecisionSources = Effect.fn("stories.sources.retireRemovedDecision")(
  function* ({ ctx, decisionId }: RemovedDecisionOptions) {
    const tx = yield* TransactionService;

    const derived = yield* tx.run(
      derivedDecisionSources
        .where("organizationId", "=", ctx.orgId)
        .where("decisionId", "=", decisionId),
    );

    return yield* retireDerivedDecisions({ ctx, sourceIds: Array.map(derived, ({ id }) => id) });
  },
);

export const storySourceServerMutators = {
  addSource: defineServerEffectMutator(
    StoryAddSourceArgsSchema,
    Effect.fn("stories.addSource.server")(function* ({
      args: { id, storyId, kind, targetId },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      yield* storyClientMutators.addSource.effect({ args: { id, storyId, kind, targetId }, ctx });

      const { source, gateKey } = yield* refreshSourceGate({ ctx, sourceId: id, kind, targetId });

      yield* recordStoryLabels({
        ctx,
        storyId,
        correction: {
          kind: "addSource",
          payload: { sourceId: id, sourceKey: source.sourceKey, sourceKind: kind },
        },
        steer: { kind: "sourceAdded", gateKey, sourceRef: source.sourceKey },
      });
      yield* defer(
        scheduler.markStoryDirty({ storyId, urgency: "normal" }),
        analytics.sessionFromCtx(ctx).capture("story_corrected", {
          story_id: storyId,
          kind: "addSource",
          source_kind: kind,
        }),
      );
    }),
  ),
  removeSource: defineServerEffectMutator(
    StorySourceIdArgsSchema,
    Effect.fn("stories.removeSource.server")(function* ({ args: { sourceId }, ctx }) {
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      const { changed } = yield* storyClientMutators.removeSource.effect({
        args: { sourceId },
        ctx,
      });
      const source = yield* sourceRow({ ctx, sourceId });

      yield* Effect.transposeMapOption(Option.fromNullable(source.postId), (postId) =>
        retireDecisionsHeldBy({ ctx, storyId: source.storyId, postId }),
      ).pipe(Effect.when(() => changed && source.kind === "conversation"));
      yield* recordStoryLabels({
        ctx,
        storyId: source.storyId,
        correction: {
          kind: "removeSource",
          payload: { sourceId, sourceKey: source.sourceKey, sourceKind: source.kind },
        },
        steer: { kind: "sourceRemoved", gateKey: source.gateKey, sourceRef: source.sourceKey },
      }).pipe(Effect.when(() => changed));
      yield* defer(
        scheduler.markStoryDirty({ storyId: source.storyId, urgency: "normal" }),
        analytics.sessionFromCtx(ctx).capture("story_corrected", {
          story_id: source.storyId,
          kind: "removeSource",
          source_kind: source.kind,
        }),
      ).pipe(Effect.when(() => changed));
    }),
  ),
  restoreSource: defineServerEffectMutator(
    StorySourceIdArgsSchema,
    Effect.fn("stories.restoreSource.server")(function* ({ args: { sourceId }, ctx }) {
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      const { changed } = yield* storyClientMutators.restoreSource.effect({
        args: { sourceId },
        ctx,
      });
      const source = yield* sourceRow({ ctx, sourceId });

      yield* recordStoryLabels({
        ctx,
        storyId: source.storyId,
        correction: {
          kind: "addSource",
          payload: {
            sourceId,
            sourceKey: source.sourceKey,
            sourceKind: source.kind,
            restored: true,
          },
        },
        steer: {
          kind: "sourceAdded",
          gateKey: source.gateKey,
          sourceRef: source.sourceKey,
          outcome: "restored",
        },
      }).pipe(Effect.when(() => changed));
      yield* defer(
        scheduler.markStoryDirty({ storyId: source.storyId, urgency: "normal" }),
        analytics.sessionFromCtx(ctx).capture("story_corrected", {
          story_id: source.storyId,
          kind: "addSource",
          source_kind: source.kind,
        }),
      ).pipe(Effect.when(() => changed));
    }),
  ),
};
