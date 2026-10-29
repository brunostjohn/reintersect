import type { SessionCtx } from "#helpers/types";
import type { StorySourceTarget } from "#mutations/stories/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException } from "#effect/errors";
import { gateColumns, readableStoryRow } from "#helpers/index";
import { assertNotComposing, findLiveStory, unavailable } from "#mutations/stories/access";
import {
  type StoryAddableSourceKind,
  StoryAddSourceArgsSchema,
  StorySourceIdArgsSchema,
} from "#mutations/stories/schemas";
import {
  resolveSourceTarget,
  STORY_SOURCE_UNAVAILABLE_MESSAGE,
} from "#mutations/stories/sourceTargets";

interface FindSourceOptions {
  readonly ctx: SessionCtx;
  readonly sourceId: string;
}

const findReadableSource = Effect.fn("stories.findReadableSource.client")(function* ({
  ctx,
  sourceId,
}: FindSourceOptions) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.storySource.where("id", "=", sourceId).where(readableStoryRow(ctx)).one())
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", unavailable(STORY_SOURCE_UNAVAILABLE_MESSAGE)),
    );
});

interface InsertPersonSourceOptions {
  readonly ctx: SessionCtx;
  readonly id: string;
  readonly storyId: string;
  readonly kind: StoryAddableSourceKind;
  readonly target: StorySourceTarget;
  readonly at: number;
}

export const insertPersonSource = Effect.fn("stories.insertPersonSource.client")(function* ({
  ctx,
  id,
  storyId,
  kind,
  target,
  at,
}: InsertPersonSourceOptions) {
  const tx = yield* TransactionService;

  const existing = yield* tx.run(
    builder.storySource
      .where("storyId", "=", storyId)
      .where("sourceKey", "=", target.sourceKey)
      .one(),
  );

  if (existing !== undefined)
    return yield* new AlreadyExistsException({
      message: "That's already part of this story.",
      entityName: "storySource",
    });

  yield* tx.mutate.storySource.insert({
    id,
    storyId,
    organizationId: ctx.orgId,
    kind,
    sourceKey: target.sourceKey,
    ...target.columns,
    ...gateColumns(target.gate),
    assignedBy: "person",
    assignedRule: "person",
    assignedByMemberId: ctx.memberId,
    state: "active",
    occurredAt: target.occurredAt,
    lastActivityAt: target.lastActivityAt,
    createdAt: at,
    updatedAt: at,
  });
});

export const storySourceClientMutators = {
  addSource: defineEffectMutator(
    StoryAddSourceArgsSchema,
    Effect.fn("stories.addSource.client")(function* ({
      args: { id, storyId, kind, targetId },
      ctx,
    }) {
      const now = yield* Clock.currentTimeMillis;

      yield* findLiveStory({ ctx, storyId });

      const target = yield* resolveSourceTarget({ ctx, kind, targetId });

      yield* insertPersonSource({ ctx, id, storyId, kind, target, at: now });
    }),
  ),
  removeSource: defineEffectMutator(
    StorySourceIdArgsSchema,
    Effect.fn("stories.removeSource.client")(function* ({ args: { sourceId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const source = yield* findReadableSource({ ctx, sourceId });
      const changed = source.state === "active";

      yield* assertNotComposing(source.storyId);

      yield* tx.mutate.storySource
        .update({
          id: sourceId,
          state: "removed",
          stateChangedAt: now,
          stateChangedByMemberId: ctx.memberId,
          updatedAt: now,
        })
        .pipe(Effect.when(() => changed));

      return { changed };
    }),
  ),
  restoreSource: defineEffectMutator(
    StorySourceIdArgsSchema,
    Effect.fn("stories.restoreSource.client")(function* ({ args: { sourceId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const source = yield* findReadableSource({ ctx, sourceId });
      const changed = source.state === "removed";

      yield* assertNotComposing(source.storyId);

      yield* tx.mutate.storySource
        .update({
          id: sourceId,
          state: "active",
          stateChangedAt: now,
          stateChangedByMemberId: ctx.memberId,
          updatedAt: now,
        })
        .pipe(Effect.when(() => changed));

      return { changed };
    }),
  ),
};
