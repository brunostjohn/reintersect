import { PrismaService } from "@reintersect/database";
import { Array, DateTime, Duration, Effect } from "effect";

export const STORY_AGENT_RUN_UNDO_WINDOW = Duration.minutes(15);

export interface LoadUnsettledBlockIdsOptions {
  readonly storyId: string;
  readonly now: DateTime.Utc;
}

export const loadUnsettledBlockIds = Effect.fn("stories.write.unsettledBlocks")(function* ({
  storyId,
  now,
}: LoadUnsettledBlockIdsOptions) {
  const db = yield* PrismaService;

  const windowStart = DateTime.toDateUtc(
    DateTime.subtractDuration(now, STORY_AGENT_RUN_UNDO_WINDOW),
  );
  const runs = yield* db.storyAgentRun.findMany({
    where: {
      storyId,
      state: "applied",
      settledAt: null,
      OR: [{ finishedAt: null }, { finishedAt: { gt: windowStart } }],
    },
    select: { segmentBlockIds: true },
  });

  return new Set(Array.flatMap(runs, ({ segmentBlockIds }) => segmentBlockIds));
});
