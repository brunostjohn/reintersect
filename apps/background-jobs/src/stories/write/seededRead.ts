import type { StoryReadResult } from "@reintersect/story-doc";
import type { StoryCollabReadOptions } from "#stories/collab/types";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Duration, Effect, Predicate, Schedule } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryDocUnseededError } from "#stories/write/errors";

export const STORY_SEEDED_READ_ATTEMPTS = 5;

const UNSEEDED_READ_RETRY = Schedule.exponential(Duration.millis(100)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(STORY_SEEDED_READ_ATTEMPTS - 1)),
);

const isUnseededRead = ({ doc }: StoryReadResult) =>
  Array.match(doc.content ?? [], {
    onEmpty: () => true,
    onNonEmpty: ([first, ...rest]) =>
      Array.isEmptyReadonlyArray(rest) &&
      first.type === STORY_NODE.title &&
      Array.isEmptyReadonlyArray(first.content ?? []),
  });

export const readSeededStory = Effect.fn("stories.write.readSeeded")(function* ({
  storyId,
  request,
}: StoryCollabReadOptions) {
  const collab = yield* StoryCollabClient;

  return yield* collab.read({ storyId, request }).pipe(
    Effect.filterOrFail(
      (read) => !isUnseededRead(read),
      () => new StoryDocUnseededError({ storyId }),
    ),
    Effect.retry({
      schedule: UNSEEDED_READ_RETRY,
      while: Predicate.isTagged("StoryDocUnseededError"),
    }),
  );
});
