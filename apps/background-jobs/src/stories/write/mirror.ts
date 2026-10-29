import { PrismaService } from "@reintersect/database";
import { Cause, Clock, Effect } from "effect";
import { refreshStoryParticipants } from "#stories/participants";
import { seedFirstDayRead } from "#stories/reads/seed";
import { coveredLastActivityAt } from "#stories/write/coveredActivity";
import { loadStoryPassFacts } from "#stories/write/passes";

export const markStoryWriting = Effect.fn("stories.write.markWriting")(function* (storyId: string) {
  const db = yield* PrismaService;

  const writingSince = new Date(yield* Clock.currentTimeMillis);

  yield* db.storyState.upsert({
    where: { storyId },
    create: { storyId, writingSince },
    update: { writingSince },
  });
});

export const clearStoryWriting = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyState.updateMany({ where: { storyId }, data: { writingSince: null } }),
  ).pipe(
    Effect.asVoid,
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Couldn't clear a story's writing mark", {
        storyId,
        cause: Cause.pretty(cause),
      }),
    ),
  );

export interface MirrorStoryWriteOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly written: boolean;
}

export const mirrorStoryWrite = Effect.fn("stories.write.mirror")(function* ({
  organizationId,
  storyId,
  written,
}: MirrorStoryWriteOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const facts = yield* loadStoryPassFacts({ organizationId, storyId });
  const lastActivityAt = coveredLastActivityAt(facts);
  const stamp = written ? { lastWrittenAt: now, writingSince: null } : { writingSince: null };

  yield* db.story.update({ where: { id: storyId }, data: { lastActivityAt } });
  yield* seedFirstDayRead({ organizationId, storyId, now }).pipe(Effect.when(() => written));
  yield* db.storyState.upsert({
    where: { storyId },
    create: { storyId, ...stamp },
    update: stamp,
  });
  yield* refreshStoryParticipants({ organizationId, storyIds: [storyId], sourceKeys: [] });
  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.write.written": written,
    "stories.write.last_activity_at": lastActivityAt.toISOString(),
  });
});
