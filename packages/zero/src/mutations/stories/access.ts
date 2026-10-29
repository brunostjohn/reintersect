import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { ParsedStoryGate, parseStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { Effect, Option, Predicate } from "effect";
import { builder } from "#builder";
import { GenerationInProgressException, NotAllowedException } from "#effect/errors";
import {
  accessibleNarrowedAgentConversation,
  hasNarrowedAccess,
  readableNarrowedStory,
} from "#helpers/index";

export const STORY_UNAVAILABLE_MESSAGE = "That story isn't available.";

export const STORY_GATE_REFUSED_MESSAGE = "You can't see that part of the story.";

export const STORY_MERGE_NARROWER_MESSAGE = "You can't merge into a story fewer people can see.";

export const STORY_COMPOSING_MESSAGE = "This story is still being written.";

export const unavailable = (message: string) => () =>
  Effect.fail(new NotAllowedException({ message }));

interface ComposeStateRow {
  readonly composeState: string | null;
}

export const refuseComposing = ({ composeState }: ComposeStateRow) =>
  Effect.when(
    Effect.fail(new GenerationInProgressException({ message: STORY_COMPOSING_MESSAGE })),
    () => composeState !== null,
  );

interface FindStoryOptions {
  readonly ctx: SessionCtx;
  readonly storyId: string;
}

const storyById = ({ ctx, storyId }: FindStoryOptions) =>
  readableNarrowedStory(ctx)(builder.story.where("id", "=", storyId));

export const findReadableStory = Effect.fn("stories.findReadableStory.client")(function* (
  options: FindStoryOptions,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(storyById(options).one())
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", unavailable(STORY_UNAVAILABLE_MESSAGE)),
    );
});

export const findLiveStory = Effect.fn("stories.findLiveStory.client")(function* (
  options: FindStoryOptions,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      storyById(options)
        .where("dismissedAt", "IS", null)
        .where("mergedIntoStoryId", "IS", null)
        .where("archivedAt", "IS", null)
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", unavailable(STORY_UNAVAILABLE_MESSAGE)),
      Effect.tap(refuseComposing),
    );
});

export const assertNotComposing = Effect.fn("stories.assertNotComposing.client")(function* (
  storyId: string,
) {
  const tx = yield* TransactionService;

  const composing = yield* tx.run(
    builder.story.where("id", "=", storyId).where("composeState", "IS NOT", null).one(),
  );

  if (composing !== undefined)
    return yield* new GenerationInProgressException({ message: STORY_COMPOSING_MESSAGE });
});

interface AssertPassesGateOptions {
  readonly ctx: SessionCtx;
  readonly gate: StoryGate | null;
}

export const assertPassesGate = Effect.fn("stories.assertPassesGate.client")(function* ({
  ctx,
  gate,
}: AssertPassesGateOptions) {
  const tx = yield* TransactionService;

  const passes = yield* Option.match(Option.fromNullable(gate), {
    onNone: () => Effect.succeed(true),
    onSome: (storyGate) =>
      ParsedStoryGate.$match(parseStoryGate(storyGate), {
        Circle: ({ teamId }) =>
          tx
            .run(hasNarrowedAccess(ctx)(builder.team.where("id", "=", teamId)).one())
            .pipe(Effect.map(Predicate.isNotUndefined)),
        Pair: ({ memberAId, memberBId }) =>
          Effect.succeed(memberAId === ctx.memberId || memberBId === ctx.memberId),
        AgentChat: ({ agentConversationId }) =>
          tx
            .run(
              accessibleNarrowedAgentConversation(ctx)(
                builder.memberAgentConversation.where("id", "=", agentConversationId),
              ).one(),
            )
            .pipe(Effect.map(Predicate.isNotUndefined)),
        Member: ({ memberId }) => Effect.succeed(memberId === ctx.memberId),
      }),
  });

  if (!passes) return yield* new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE });
});
