import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { STORY_PHASE_RANK, type StoryPhase } from "@reintersect/effect/schema";
import { Clock, Duration, Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  rowCtid,
  runMutator,
  runTransaction,
  STORY_SEED_TIME,
  sandboxBrunoCtx,
  seedStory,
  storySeedMinute,
} from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { STORY_UNAVAILABLE_MESSAGE } from "#mutations/stories/access";
import { storyLifecycleClientMutators } from "#mutations/stories/lifecycle";
import { STORY_UPDATE_REQUEST_COOLDOWN } from "#mutations/stories/schemas";

type Ctx = typeof BRUNO_CTX;

const UNAVAILABLE = Exit.fail(new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE }));

const PHASE_SET_AT = STORY_SEED_TIME + 60_000;

interface SetPhaseOptions {
  readonly storyId: string;
  readonly phase: StoryPhase;
  readonly waitingOnMemberId?: string;
}

const setPhase = (ctx: Ctx, { storyId, phase, waitingOnMemberId }: SetPhaseOptions) =>
  runTransaction(
    storyLifecycleClientMutators.setPhase.effect({
      args: { storyId, phase, waitingOnMemberId, changeId: createId(), at: PHASE_SET_AT },
      ctx,
    }),
  ).pipe(Effect.exit);

const storyRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.story.findUniqueOrThrow({ where: { id } }));

const phaseChangesOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) => db.storyPhaseChange.findMany({ where: { storyId } }));

describe("[zero.client] stories.setPhase", () => {
  it.effect(
    "records a person-set phase with its rank and a phase change, and skips a repeat",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory({ waitingOnLabel: "the vendor" });

        expect(
          yield* setPhase(BRUNO_CTX, {
            storyId: story.id,
            phase: "waiting",
            waitingOnMemberId: FABIA_MEMBER_ID,
          }),
        ).toStrictEqual(Exit.succeed({ changed: true }));
        expect(yield* storyRow(story.id)).toMatchObject({
          phase: "waiting",
          phaseRank: STORY_PHASE_RANK.waiting,
          phaseSource: "person",
          phaseChangedAt: new Date(PHASE_SET_AT),
          waitingOnMemberIds: [FABIA_MEMBER_ID],
          waitingOnLabel: null,
        });
        expect(yield* phaseChangesOf(story.id)).toMatchObject([
          {
            phase: "waiting",
            fromPhase: "discussing",
            source: "person",
            memberId: BRUNO_MEMBER_ID,
            at: new Date(PHASE_SET_AT),
          },
        ]);

        expect(
          yield* setPhase(BRUNO_CTX, {
            storyId: story.id,
            phase: "waiting",
            waitingOnMemberId: FABIA_MEMBER_ID,
          }),
        ).toStrictEqual(Exit.succeed({ changed: false }));
        expect(yield* phaseChangesOf(story.id)).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps the outside people a story waits on until a person moves its status",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const story = yield* seedStory({ phase: "waiting", waitingOnLabel: "the vendor" });

        yield* db.story.update({
          where: { id: story.id },
          data: {
            waitingOnPersonIds: ["person-dana", "person-eve"],
            waitingOnProbablePersonIds: ["person-eve"],
          },
        });

        expect(yield* setPhase(BRUNO_CTX, { storyId: story.id, phase: "waiting" })).toStrictEqual(
          Exit.succeed({ changed: true }),
        );
        expect(yield* storyRow(story.id)).toMatchObject({
          phase: "waiting",
          phaseSource: "person",
          waitingOnPersonIds: ["person-dana", "person-eve"],
          waitingOnProbablePersonIds: ["person-eve"],
          waitingOnLabel: "the vendor",
        });

        expect(
          yield* setPhase(BRUNO_CTX, {
            storyId: story.id,
            phase: "waiting",
            waitingOnMemberId: FABIA_MEMBER_ID,
          }),
        ).toStrictEqual(Exit.succeed({ changed: true }));
        expect(yield* storyRow(story.id)).toMatchObject({
          waitingOnMemberIds: [FABIA_MEMBER_ID],
          waitingOnPersonIds: [],
          waitingOnProbablePersonIds: [],
          waitingOnLabel: null,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses unreadable or dismissed stories and a waiting-on person for another phase",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const circleStory = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });
        const dismissed = yield* seedStory({ dismissedAt: storySeedMinute(1) });
        const outsider = yield* sandboxBrunoCtx;

        expect(yield* setPhase(outsider, { storyId: story.id, phase: "done" })).toStrictEqual(
          UNAVAILABLE,
        );
        expect(
          yield* setPhase(FABIA_CTX, { storyId: circleStory.id, phase: "done" }),
        ).toStrictEqual(UNAVAILABLE);
        expect(yield* setPhase(BRUNO_CTX, { storyId: dismissed.id, phase: "done" })).toStrictEqual(
          UNAVAILABLE,
        );
        expect(
          yield* setPhase(BRUNO_CTX, {
            storyId: story.id,
            phase: "doing",
            waitingOnMemberId: FABIA_MEMBER_ID,
          }),
        ).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "Only a waiting story waits on someone.",
              argumentName: "waitingOnMemberId",
            }),
          ),
        );
        expect(yield* phaseChangesOf(story.id)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] stories.dismiss and stories.restore", () => {
  it.effect(
    "dismisses and restores a story, skipping repeats and refusing outsiders",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const circleStory = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });
        const dismiss = (ctx: Ctx, storyId: string) =>
          runTransaction(
            storyLifecycleClientMutators.dismiss.effect({ args: { storyId }, ctx }),
          ).pipe(Effect.exit);
        const restore = (ctx: Ctx, storyId: string) =>
          runTransaction(
            storyLifecycleClientMutators.restore.effect({ args: { storyId }, ctx }),
          ).pipe(Effect.exit);

        expect(yield* dismiss(BRUNO_CTX, story.id)).toStrictEqual(Exit.succeed({ changed: true }));
        expect(yield* storyRow(story.id)).toMatchObject({
          dismissedAt: expect.any(Date),
          dismissedByMemberId: BRUNO_MEMBER_ID,
        });
        expect(yield* dismiss(FABIA_CTX, story.id)).toStrictEqual(Exit.succeed({ changed: false }));
        expect((yield* storyRow(story.id)).dismissedByMemberId).toBe(BRUNO_MEMBER_ID);

        expect(yield* restore(FABIA_CTX, story.id)).toStrictEqual(Exit.succeed({ changed: true }));
        expect(yield* storyRow(story.id)).toMatchObject({
          dismissedAt: null,
          dismissedByMemberId: null,
        });
        expect(yield* restore(FABIA_CTX, story.id)).toStrictEqual(Exit.succeed({ changed: false }));

        expect(yield* dismiss(FABIA_CTX, circleStory.id)).toStrictEqual(UNAVAILABLE);
        expect((yield* storyRow(circleStory.id)).dismissedAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] stories.merge", () => {
  it.effect(
    "checks both stories are live and readable and leaves the merge itself to the server",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const into = yield* seedStory();
        const circleStory = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });
        const merged = yield* seedStory({ mergedIntoStoryId: into.id });
        const merge = (ctx: Ctx, storyId: string, intoStoryId: string) =>
          runMutator(storyLifecycleClientMutators.merge, {
            args: { storyId, intoStoryId },
            ctx,
          }).pipe(Effect.exit);

        expect(yield* merge(FABIA_CTX, story.id, story.id)).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "A story can't be merged into itself.",
              argumentName: "intoStoryId",
            }),
          ),
        );
        expect(yield* merge(FABIA_CTX, story.id, circleStory.id)).toStrictEqual(UNAVAILABLE);
        expect(yield* merge(FABIA_CTX, merged.id, into.id)).toStrictEqual(UNAVAILABLE);
        expect(yield* merge(FABIA_CTX, story.id, merged.id)).toStrictEqual(UNAVAILABLE);

        const before = yield* rowCtid("Story", story.id);

        expect(yield* merge(FABIA_CTX, story.id, into.id)).toStrictEqual(Exit.void);
        expect(yield* rowCtid("Story", story.id)).toBe(before);
        expect((yield* storyRow(story.id)).mergedIntoStoryId).toBeNull();
        expect(yield* merge(FABIA_CTX, story.id, into.id)).toStrictEqual(Exit.void);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] stories.requestUpdate", () => {
  it.effect(
    "requests an update once per cooldown and leaves the story row untouched inside it",
    () =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const story = yield* seedStory();
        const stale = yield* seedStory({
          updateRequestedAt: new Date(
            now - Duration.toMillis(STORY_UPDATE_REQUEST_COOLDOWN) - 60_000,
          ),
        });
        const requestUpdate = (storyId: string) =>
          runTransaction(
            storyLifecycleClientMutators.requestUpdate.effect({
              args: { storyId },
              ctx: FABIA_CTX,
            }),
          ).pipe(Effect.exit);

        expect(yield* requestUpdate(story.id)).toStrictEqual(Exit.succeed({ requested: true }));
        expect((yield* storyRow(story.id)).updateRequestedAt).toBeInstanceOf(Date);

        const before = yield* rowCtid("Story", story.id);

        expect(yield* requestUpdate(story.id)).toStrictEqual(Exit.succeed({ requested: false }));
        expect(yield* rowCtid("Story", story.id)).toBe(before);
        expect(yield* requestUpdate(stale.id)).toStrictEqual(Exit.succeed({ requested: true }));
        expect((yield* storyRow(stale.id)).updateRequestedAt?.getTime()).toBeGreaterThanOrEqual(
          now,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
