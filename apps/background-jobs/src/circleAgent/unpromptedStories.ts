import type { Audience } from "#ai/tools/audience";
import type { StoryContextLine } from "#ai/types";
import type { CircleAgentReader } from "./contextTypes";
import type { UnpromptedAnchor } from "./unpromptedTypes";
import { Array, Effect, Match, pipe } from "effect";
import { STORY_CONTEXT_LIMIT, storyContextLines } from "#ai/storiesContext";
import { StoryContextSource } from "#ai/types";

export const anchorStorySources = (anchor: UnpromptedAnchor) =>
  Match.value(anchor).pipe(
    Match.tagsExhaustive({
      Thread: ({ postId }) => [StoryContextSource.Conversation({ conversationId: postId })],
      NewMessage: () => Array.empty<StoryContextSource>(),
      Overlap: ({ homePostId, otherPostId }) => [
        StoryContextSource.SharedConversations({ conversationIds: [homePostId, otherPostId] }),
        StoryContextSource.Conversation({ conversationId: homePostId }),
      ],
    }),
  );

export const mergeStoryLines = (lists: ReadonlyArray<ReadonlyArray<StoryContextLine>>) =>
  pipe(
    Array.flatten(lists),
    Array.dedupeWith((left, right) => left.storyId === right.storyId),
    Array.take(STORY_CONTEXT_LIMIT),
  );

export interface UnpromptedStoryLinesOptions {
  readonly reader: CircleAgentReader;
  readonly audience: Audience;
  readonly anchor: UnpromptedAnchor;
}

export const unpromptedStoryLines = Effect.fn("circleAgent.unprompted.storyLines")(function* ({
  reader,
  audience,
  anchor,
}: UnpromptedStoryLinesOptions) {
  const lines = yield* Effect.forEach(anchorStorySources(anchor), (source) =>
    storyContextLines({ reader, audience, source }),
  );

  return mergeStoryLines(lines);
});
