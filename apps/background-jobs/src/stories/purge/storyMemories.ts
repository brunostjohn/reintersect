import type { ScrubStoryRowsOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { currentStoryEditMemories, retractStoryMemories } from "#stories/memory/retract";
import { citingBlocks } from "./citations.ts";

export const retireCitedStoryMemories = Effect.fn("stories.purge.storyMemories")(function* ({
  organizationId,
  refs,
}: ScrubStoryRowsOptions) {
  const db = yield* PrismaService;

  const blocks = yield* citingBlocks({ organizationId, refs });

  if (!Array.isNonEmptyReadonlyArray(blocks)) return 0;

  const steers = yield* db.storySteer.findMany({
    where: {
      organizationId,
      OR: Array.map(blocks, ({ storyId, blockId }) => ({ storyId, blockId })),
    },
    select: { id: true },
  });

  if (!Array.isNonEmptyReadonlyArray(steers)) return 0;

  const memories = yield* currentStoryEditMemories({
    organizationId,
    steerIds: Array.map(steers, ({ id }) => id),
    citingStoryIds: [],
  });
  const memoryIds = Array.map(memories, ({ id }) => id);

  yield* db.storyMemoryFact
    .deleteMany({ where: { memoryId: { in: memoryIds } } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(memoryIds)));

  return yield* retractStoryMemories({ organizationId, memoryIds });
});
