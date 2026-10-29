import type { RevertPersonMergeOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { requestStorySearchSyncQuietly } from "#stories/searchSync";

export const revertPersonMerge = Effect.fn("stories.merge.revert")(function* ({
  organizationId,
  storyId,
  intoStoryId,
  reason,
}: RevertPersonMergeOptions) {
  const db = yield* PrismaService;

  const released = yield* db.story.updateMany({
    where: { id: storyId, organizationId, mergedIntoStoryId: intoStoryId },
    data: { mergedIntoStoryId: null },
  });

  yield* requestStorySearchSyncQuietly([storyId]).pipe(Effect.when(() => released.count > 0));
  yield* Effect.annotateCurrentSpan("stories.merge.reverted", released.count);
  yield* Effect.logWarning(
    "A story merge moved nothing; released the story if it still pointed at the target",
    {
      storyId,
      intoStoryId,
      reason,
    },
  );
});
