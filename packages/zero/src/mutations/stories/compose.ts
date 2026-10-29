import { TransactionService } from "@reintersect/effect/clientServices";
import { STORY_PHASE_RANK } from "@reintersect/effect/schema";
import { Clock, Effect, Option, String } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { activeWorkspace, readableNarrowedStory } from "#helpers/index";
import { manualStoryEmoji } from "#mutations/stories/manualEmoji";
import { emptyStoryPeople } from "#mutations/stories/rowDefaults";
import {
  STORY_WORKING_TITLE_MAX_LENGTH,
  StoryFindThreadArgsSchema,
  StoryIdArgsSchema,
} from "#mutations/stories/schemas";

export const STORY_THREAD_REFUSED_MESSAGE = "You can't start a story here.";

export const STORY_COMPOSE_RETRY_REFUSED_MESSAGE = "That story can't be retried.";

const clipTitle = (text: string) => {
  if (text.length <= STORY_WORKING_TITLE_MAX_LENGTH) return text;

  const clipped = text.slice(0, STORY_WORKING_TITLE_MAX_LENGTH);
  const lastSpace = clipped.lastIndexOf(" ");

  return lastSpace > 0 ? clipped.slice(0, lastSpace) : clipped;
};

export const workingStoryTitle = (prompt: string) =>
  String.capitalize(clipTitle(prompt.replace(/\s+/g, " ").trim()).trimEnd());

export const storyComposeClientMutators = {
  findThread: defineEffectMutator(
    StoryFindThreadArgsSchema,
    Effect.fn("stories.findThread.client")(function* ({ args: { storyId, prompt }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const workspace = yield* tx.run(activeWorkspace(ctx)(builder.organization).one());

      if (workspace === undefined)
        return yield* new NotAllowedException({ message: STORY_THREAD_REFUSED_MESSAGE });

      yield* tx.mutate.story.insert({
        id: storyId,
        organizationId: ctx.orgId,
        audienceKind: "workspace",
        emoji: manualStoryEmoji(storyId),
        title: workingStoryTitle(prompt),
        titleSource: "machine",
        phase: "discussing",
        phaseRank: STORY_PHASE_RANK.discussing,
        phaseSource: "machine",
        phaseChangedAt: now,
        ...emptyStoryPeople(),
        startedAt: now,
        lastActivityAt: now,
        createdByKind: "person",
        createdByMemberId: ctx.memberId,
        composeState: "finding",
        composePrompt: prompt,
        composeFailure: null,
        composeRequestedByMemberId: ctx.memberId,
        createdAt: now,
        updatedAt: now,
      });
      yield* tx.mutate.storyState.insert({ storyId, docRevision: 0, updatedAt: now });
    }),
  ),
  retryCompose: defineEffectMutator(
    StoryIdArgsSchema,
    Effect.fn("stories.retryCompose.client")(function* ({ args: { storyId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          readableNarrowedStory(ctx)(builder.story.where("id", "=", storyId))
            .where("composeRequestedByMemberId", "=", ctx.memberId)
            .where("composeState", "IN", ["empty", "failed"])
            .where("dismissedAt", "IS", null)
            .where("mergedIntoStoryId", "IS", null)
            .where("archivedAt", "IS", null)
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(new NotAllowedException({ message: STORY_COMPOSE_RETRY_REFUSED_MESSAGE })),
          ),
        );
      yield* tx.mutate.story.update({
        id: storyId,
        composeState: "finding",
        composeFailure: null,
        updatedAt: now,
      });
    }),
  ),
};
