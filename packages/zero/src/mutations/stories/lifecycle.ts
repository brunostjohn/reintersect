import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { STORY_PHASE_RANK, type StoryPhase } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, Equivalence, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";
import { findLiveStory, findReadableStory } from "#mutations/stories/access";
import {
  STORY_UPDATE_REQUEST_COOLDOWN,
  StoryIdArgsSchema,
  StoryMergeArgsSchema,
  StorySetPhaseArgsSchema,
} from "#mutations/stories/schemas";

const sameMemberIds = Array.getEquivalence(Equivalence.string);

interface WaitingOnOptions {
  readonly ctx: SessionCtx;
  readonly phase: StoryPhase;
  readonly waitingOnMemberId: string | undefined;
}

const waitingOnMemberIdsFor = Effect.fn("stories.waitingOnMemberIdsFor.client")(function* ({
  ctx,
  phase,
  waitingOnMemberId,
}: WaitingOnOptions) {
  const tx = yield* TransactionService;

  if (waitingOnMemberId === undefined) return [];
  if (phase !== "waiting")
    return yield* new InvalidArgumentException({
      message: "Only a waiting story waits on someone.",
      argumentName: "waitingOnMemberId",
    });

  yield* tx
    .run(
      builder.member
        .where("id", "=", waitingOnMemberId)
        .where("organizationId", "=", ctx.orgId)
        .where("deactivated", "=", false)
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(
          new InvalidArgumentException({
            message: "That person isn't in this workspace.",
            argumentName: "waitingOnMemberId",
          }),
        ),
      ),
    );

  return [waitingOnMemberId];
});

export const storyLifecycleClientMutators = {
  setPhase: defineEffectMutator(
    StorySetPhaseArgsSchema,
    Effect.fn("stories.setPhase.client")(function* ({
      args: { storyId, phase, waitingOnMemberId, changeId, at },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const story = yield* findLiveStory({ ctx, storyId });
      const waitingOnMemberIds = yield* waitingOnMemberIdsFor({ ctx, phase, waitingOnMemberId });
      const phaseChanged = story.phase !== phase;
      const moved = phaseChanged || !sameMemberIds(story.waitingOnMemberIds, waitingOnMemberIds);
      const changed = moved || story.phaseSource !== "person";

      yield* tx.mutate.story
        .update({
          id: storyId,
          phase,
          phaseRank: STORY_PHASE_RANK[phase],
          phaseSource: "person",
          phaseChangedAt: phaseChanged ? at : story.phaseChangedAt,
          waitingOnMemberIds,
          waitingOnPersonIds: moved ? [] : story.waitingOnPersonIds,
          waitingOnProbablePersonIds: moved ? [] : story.waitingOnProbablePersonIds,
          waitingOnLabel: moved ? null : story.waitingOnLabel,
          updatedAt: now,
        })
        .pipe(Effect.when(() => changed));
      yield* tx.mutate.storyPhaseChange
        .insert({
          id: changeId,
          storyId,
          phase,
          fromPhase: story.phase,
          source: "person",
          memberId: ctx.memberId,
          at,
          createdAt: at,
        })
        .pipe(Effect.when(() => phaseChanged));

      return { changed };
    }),
  ),
  dismiss: defineEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.dismiss.client")(function* ({ args: { storyId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const story = yield* findReadableStory({ ctx, storyId });
      const changed = story.dismissedAt == null;

      yield* tx.mutate.story
        .update({
          id: storyId,
          dismissedAt: now,
          dismissedByMemberId: ctx.memberId,
          updatedAt: now,
        })
        .pipe(Effect.when(() => changed));

      return { changed };
    }),
  ),
  restore: defineEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.restore.client")(function* ({ args: { storyId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const story = yield* findReadableStory({ ctx, storyId });
      const changed = story.dismissedAt != null;

      yield* tx.mutate.story
        .update({ id: storyId, dismissedAt: null, dismissedByMemberId: null, updatedAt: now })
        .pipe(Effect.when(() => changed));

      return { changed };
    }),
  ),
  merge: defineEffectMutator(
    StoryMergeArgsSchema,
    Effect.fn("stories.merge.client")(function* ({ args: { storyId, intoStoryId }, ctx }) {
      if (storyId === intoStoryId)
        return yield* new InvalidArgumentException({
          message: "A story can't be merged into itself.",
          argumentName: "intoStoryId",
        });

      yield* findLiveStory({ ctx, storyId });
      yield* findLiveStory({ ctx, storyId: intoStoryId });
    }),
  ),
  requestUpdate: defineEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.requestUpdate.client")(function* ({ args: { storyId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const story = yield* findLiveStory({ ctx, storyId });
      const requested = Option.match(Option.fromNullable(story.updateRequestedAt), {
        onNone: () => true,
        onSome: (requestedAt) =>
          now - requestedAt >= Duration.toMillis(STORY_UPDATE_REQUEST_COOLDOWN),
      });

      yield* tx.mutate.story
        .update({ id: storyId, updateRequestedAt: now, updatedAt: now })
        .pipe(Effect.when(() => requested));

      return { requested };
    }),
  ),
};
