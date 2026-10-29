import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Duration, Effect } from "effect";
import { STORY_READ_SEED_WINDOW, seedFirstDayRead } from "#stories/reads/seed";

const FIRST_DAY = new Date("2026-10-20T09:00:00.000Z");

const FIRST_WRITE = new Date("2026-10-20T09:03:00.000Z");

const NEXT_WEEK = new Date(FIRST_DAY.getTime() + 7 * Duration.toMillis(STORY_READ_SEED_WINDOW));

interface SeedStoryOptions {
  readonly createdAt: Date;
  readonly createdByKind?: "agent" | "person";
  readonly lastWrittenAt?: Date;
}

const seedStory = ({ createdAt, createdByKind = "agent", lastWrittenAt }: SeedStoryOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        title: "Pricing",
        createdByKind,
        createdByMemberId: createdByKind === "person" ? FABIA_MEMBER_ID : null,
        createdAt,
        state: { create: { lastWrittenAt } },
      },
      select: { id: true },
    }),
  );

const seed = (storyId: string, now = FIRST_WRITE) =>
  seedFirstDayRead({ organizationId: REINTERSECT_ORG_ID, storyId, now });

const readThroughOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.findUniqueOrThrow({ where: { id: storyId }, select: { readThroughAt: true } }),
  ).pipe(Effect.map(({ readThroughAt }) => readThroughAt));

describe("seedFirstDayRead", () => {
  it.effect(
    "starts a story from a workspace's first day read through its first write, once",
    () =>
      Effect.gen(function* () {
        const first = yield* seedStory({ createdAt: FIRST_DAY });
        const sameDay = yield* seedStory({
          createdAt: new Date(FIRST_DAY.getTime() + Duration.toMillis(Duration.hours(20))),
        });

        expect(yield* seed(first.id)).toBe(true);
        expect(yield* readThroughOf(first.id)).toEqual(FIRST_WRITE);
        expect(yield* seed(first.id, NEXT_WEEK)).toBe(false);
        expect(yield* readThroughOf(first.id)).toEqual(FIRST_WRITE);
        expect(yield* seed(sameDay.id)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "reads through the first write's own revision and status even when the database clock ran ahead",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const story = yield* seedStory({ createdAt: FIRST_DAY });
        const revisionAt = new Date(FIRST_WRITE.getTime() + 2000);
        const phaseAt = new Date(FIRST_WRITE.getTime() + 1000);

        yield* db.storyRevision.create({
          data: {
            storyId: story.id,
            actorKind: "agent",
            reason: "urgent",
            summary: "Started the story",
            at: revisionAt,
          },
        });
        yield* db.storyPhaseChange.create({
          data: {
            storyId: story.id,
            phase: "doing",
            fromPhase: "discussing",
            source: "machine",
            at: phaseAt,
          },
        });

        expect(yield* seed(story.id)).toBe(true);
        expect(yield* readThroughOf(story.id)).toEqual(revisionAt);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves later stories, stories people started and stories already written to count as new",
    () =>
      Effect.gen(function* () {
        yield* seedStory({ createdAt: FIRST_DAY });

        const later = yield* seedStory({ createdAt: NEXT_WEEK });
        const personal = yield* seedStory({ createdAt: FIRST_DAY, createdByKind: "person" });
        const written = yield* seedStory({ createdAt: FIRST_DAY, lastWrittenAt: FIRST_WRITE });

        expect(yield* seed(later.id, NEXT_WEEK)).toBe(false);
        expect(yield* seed(personal.id)).toBe(false);
        expect(yield* seed(written.id)).toBe(false);
        expect(yield* readThroughOf(later.id)).toBeNull();
        expect(yield* readThroughOf(personal.id)).toBeNull();
        expect(yield* readThroughOf(written.id)).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
