import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Option } from "effect";

export const STORY_READ_SEED_WINDOW = Duration.days(1);

export interface SeedFirstDayReadOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly now: Date;
}

export const seedFirstDayRead = Effect.fn("stories.reads.seedFirstDay")(function* ({
  organizationId,
  storyId,
  now,
}: SeedFirstDayReadOptions) {
  const db = yield* PrismaService;

  const story = yield* db.story.findUnique({
    where: { id: storyId },
    select: {
      createdByKind: true,
      createdAt: true,
      readThroughAt: true,
      state: { select: { lastWrittenAt: true } },
    },
  });
  const firstWrite = Option.filter(
    Option.fromNullable(story),
    ({ createdByKind, readThroughAt, state }) =>
      createdByKind === "agent" && readThroughAt === null && state?.lastWrittenAt == null,
  );

  if (Option.isNone(firstWrite)) return false;

  const windowStart = new Date(
    firstWrite.value.createdAt.getTime() - Duration.toMillis(STORY_READ_SEED_WINDOW),
  );
  const earlier = yield* db.story
    .findFirst({
      where: { organizationId, createdByKind: "agent", createdAt: { lt: windowStart } },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(earlier)) return false;

  const revisions = yield* db.storyRevision.aggregate({
    where: { storyId },
    _max: { at: true },
  });
  const phaseChanges = yield* db.storyPhaseChange.aggregate({
    where: { storyId },
    _max: { at: true },
  });
  const seededAt = new Date(
    Math.max(
      now.getTime(),
      revisions._max.at?.getTime() ?? 0,
      phaseChanges._max.at?.getTime() ?? 0,
    ),
  );
  const seeded = yield* db.story.updateMany({
    where: { id: storyId, readThroughAt: null },
    data: { readThroughAt: seededAt },
  });

  yield* Effect.annotateCurrentSpan({ "story.id": storyId, "stories.read.seeded": seeded.count });

  return seeded.count > 0;
});
