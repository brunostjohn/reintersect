import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { Effect, Exit, TestClock } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runTransaction,
  STORY_SEED_TIME,
  seedStory,
} from "#__test__/index";
import { storyReadClientMutators } from "#mutations/stories/reads";

type Ctx = typeof BRUNO_CTX;

const MINUTE = 60_000;

const markRead = (ctx: Ctx, storyId: string) =>
  Effect.flatMap(Effect.clock, (clock) =>
    runTransaction(
      storyReadClientMutators.markRead
        .effect({ args: { storyId }, ctx })
        .pipe(Effect.withClock(clock)),
    ),
  ).pipe(Effect.exit);

const readsOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) => db.memberStoryRead.findMany({ where: { storyId } }));

describe("[zero.client] stories.markRead", () => {
  it.effect(
    "stamps the reader's own mark at the current time and moves it forward on the next open",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();

        yield* TestClock.setTime(STORY_SEED_TIME + MINUTE);

        expect(yield* markRead(FABIA_CTX, story.id)).toStrictEqual(Exit.void);
        expect(yield* readsOf(story.id)).toStrictEqual([
          {
            memberId: FABIA_MEMBER_ID,
            storyId: story.id,
            readAt: new Date(STORY_SEED_TIME + MINUTE),
          },
        ]);

        yield* TestClock.setTime(STORY_SEED_TIME + 5 * MINUTE);

        expect(yield* markRead(FABIA_CTX, story.id)).toStrictEqual(Exit.void);
        expect(yield* markRead(BRUNO_CTX, story.id)).toStrictEqual(Exit.void);

        const reads = yield* readsOf(story.id);
        const readAt = new Date(STORY_SEED_TIME + 5 * MINUTE);

        expect(reads).toHaveLength(2);
        expect(reads).toEqual(
          expect.arrayContaining([
            { memberId: BRUNO_MEMBER_ID, storyId: story.id, readAt },
            { memberId: FABIA_MEMBER_ID, storyId: story.id, readAt },
          ]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "never moves a mark back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const story = yield* seedStory();
        const later = new Date(STORY_SEED_TIME + 10 * MINUTE);

        yield* db.memberStoryRead.create({
          data: { memberId: FABIA_MEMBER_ID, storyId: story.id, readAt: later },
        });
        yield* TestClock.setTime(STORY_SEED_TIME + MINUTE);

        expect(yield* markRead(FABIA_CTX, story.id)).toStrictEqual(Exit.void);
        expect(yield* readsOf(story.id)).toMatchObject([{ readAt: later }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "writes nothing for a story the reader can't open",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory({ audienceKind: "circle", audienceTeamId: BRUNO_TEAM_ID });

        yield* TestClock.setTime(STORY_SEED_TIME + MINUTE);

        expect(yield* markRead(FABIA_CTX, story.id)).toStrictEqual(Exit.void);
        expect(yield* markRead(FABIA_CTX, "missing-story")).toStrictEqual(Exit.void);
        expect(yield* readsOf(story.id)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
