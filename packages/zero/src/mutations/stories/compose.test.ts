import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { STORY_PHASE_RANK } from "@reintersect/effect/schema";
import { Array, Effect, Either, Exit, Schema, TestClock } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runTransaction,
  runZQL,
  STORY_SEED_TIME,
  seedStorySource,
} from "#__test__/index";
import { GenerationInProgressException, NotAllowedException } from "#effect/errors";
import { STORY_COMPOSING_MESSAGE } from "#mutations/stories/access";
import {
  STORY_COMPOSE_RETRY_REFUSED_MESSAGE,
  storyComposeClientMutators,
  workingStoryTitle,
} from "#mutations/stories/compose";
import { storyGuidanceClientMutators } from "#mutations/stories/guidance";
import { storyLifecycleClientMutators } from "#mutations/stories/lifecycle";
import { manualStoryEmoji } from "#mutations/stories/manualEmoji";
import { StoryFindThreadArgsSchema } from "#mutations/stories/schemas";
import { storySourceClientMutators } from "#mutations/stories/sources";
import { storyQueries } from "#queries/stories";

type Ctx = typeof BRUNO_CTX;

const PROMPT = "everything about   pricing and the new plans";

const COMPOSING = Exit.fail(
  new GenerationInProgressException({ message: STORY_COMPOSING_MESSAGE }),
);

const TEST_TIMEOUT = { timeout: 30_000 };

const findThread = (ctx: Ctx, prompt = PROMPT) =>
  Effect.gen(function* () {
    const storyId = createId();

    yield* TestClock.setTime(STORY_SEED_TIME);

    const exit = yield* runMutator(storyComposeClientMutators.findThread, {
      args: { storyId, prompt },
      ctx,
    }).pipe(Effect.exit);

    return { storyId, exit };
  });

const setCompose = (storyId: string, composeState: "finding" | "failed" | null) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.update({
      where: { id: storyId },
      data: {
        composeState,
        composeFailure: composeState === "failed" ? "model_failed" : null,
      },
    }),
  );

const listedIds = (ctx: Ctx) =>
  runZQL(storyQueries.page.fn({ args: { dir: "backward", limit: 50, start: null }, ctx })).pipe(
    Effect.map((rows) => Array.map(rows, ({ id }) => id)),
  );

const openedById = (ctx: Ctx, storyId: string) =>
  runZQL(storyQueries.byId.fn({ args: { storyId }, ctx })).pipe(
    Effect.map((row) => row !== undefined),
  );

describe("[zero.client] stories.findThread", () => {
  it.effect(
    "starts a workspace story the requester is composing, titled from the prompt",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { storyId, exit } = yield* findThread(BRUNO_CTX);

        expect(exit).toStrictEqual(Exit.void);
        expect(
          yield* db.story.findUnique({ where: { id: storyId }, include: { state: true } }),
        ).toMatchObject({
          organizationId: BRUNO_CTX.orgId,
          audienceKind: "workspace",
          title: "Everything about pricing and the new plans",
          titleSource: "machine",
          emoji: manualStoryEmoji(storyId),
          phase: "discussing",
          phaseRank: STORY_PHASE_RANK.discussing,
          createdByKind: "person",
          createdByMemberId: BRUNO_MEMBER_ID,
          composeState: "finding",
          composePrompt: "everything about   pricing and the new plans",
          composeFailure: null,
          composeRequestedByMemberId: BRUNO_MEMBER_ID,
          state: { docRevision: 0 },
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it("keeps the prompt between 3 and 500 characters once trimmed", () => {
    const decode = (prompt: string) =>
      Either.isRight(
        Schema.decodeUnknownEither(StoryFindThreadArgsSchema)({ storyId: createId(), prompt }),
      );

    expect([
      decode("  ab  "),
      decode(" abc "),
      decode("a".repeat(500)),
      decode("a".repeat(501)),
    ]).toStrictEqual([false, true, true, false]);
  });

  it("clips the working title to 60 characters on a word and capitalises it", () => {
    expect(workingStoryTitle("  pricing  ")).toBe("Pricing");
    expect(
      workingStoryTitle(
        "everything about the pricing page rebuild and the new enterprise plans we discussed",
      ),
    ).toBe("Everything about the pricing page rebuild and the new");
    expect(workingStoryTitle("a".repeat(70))).toBe("A".concat("a".repeat(59)));
  });
});

describe("[zero.client] composing story visibility", () => {
  it.effect(
    "shows a composing story only to its requester, then to everyone once it's written",
    () =>
      Effect.gen(function* () {
        const { storyId } = yield* findThread(BRUNO_CTX);

        expect({
          requesterList: Array.contains(yield* listedIds(BRUNO_CTX), storyId),
          requesterPage: yield* openedById(BRUNO_CTX, storyId),
          otherList: Array.contains(yield* listedIds(FABIA_CTX), storyId),
          otherPage: yield* openedById(FABIA_CTX, storyId),
        }).toStrictEqual({
          requesterList: true,
          requesterPage: true,
          otherList: false,
          otherPage: false,
        });

        yield* setCompose(storyId, null);

        expect({
          otherList: Array.contains(yield* listedIds(FABIA_CTX), storyId),
          otherPage: yield* openedById(FABIA_CTX, storyId),
        }).toStrictEqual({ otherList: true, otherPage: true });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps a composing story out of the stories a conversation belongs to for anyone else",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { storyId } = yield* findThread(BRUNO_CTX);
        const source = yield* seedStorySource({ storyId });

        yield* db.storySource.update({
          where: { id: source.id },
          data: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });

        const storiesFor = (ctx: Ctx) =>
          runZQL(
            storyQueries.forConversation.fn({
              args: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
              ctx,
            }),
          ).pipe(Effect.map((rows) => Array.map(rows, (row) => row.storyId)));

        expect(Array.contains(yield* storiesFor(BRUNO_CTX), storyId)).toBe(true);
        expect(Array.contains(yield* storiesFor(FABIA_CTX), storyId)).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

describe("[zero.client] edits while composing", () => {
  it.effect(
    "refuses phase, source and guidance changes until the story is written",
    () =>
      Effect.gen(function* () {
        const { storyId } = yield* findThread(BRUNO_CTX);
        const source = yield* seedStorySource({ storyId });

        const setPhase = runTransaction(
          storyLifecycleClientMutators.setPhase.effect({
            args: { storyId, phase: "doing", changeId: createId(), at: STORY_SEED_TIME },
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);
        const addSource = runTransaction(
          storySourceClientMutators.addSource.effect({
            args: {
              id: createId(),
              storyId,
              kind: "conversation",
              targetId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            },
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);
        const removeSource = runTransaction(
          storySourceClientMutators.removeSource.effect({
            args: { sourceId: source.id },
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);
        const addGuidance = runTransaction(
          storyGuidanceClientMutators.addGuidance.effect({
            args: {
              id: createId(),
              storyId,
              gate: null,
              kind: "instruction",
              text: "Keep it short",
              createdAt: STORY_SEED_TIME,
            },
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);

        expect([
          yield* setPhase,
          yield* addSource,
          yield* removeSource,
          yield* addGuidance,
        ]).toStrictEqual([COMPOSING, COMPOSING, COMPOSING, COMPOSING]);

        yield* setCompose(storyId, null);

        expect(yield* setPhase).toStrictEqual(Exit.succeed({ changed: true }));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

describe("[zero.client] stories.retryCompose", () => {
  it.effect(
    "sends a failed story back to finding for its requester only",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { storyId } = yield* findThread(BRUNO_CTX);
        const retry = (ctx: Ctx) =>
          runMutator(storyComposeClientMutators.retryCompose, { args: { storyId }, ctx }).pipe(
            Effect.exit,
          );
        const refused = Exit.fail(
          new NotAllowedException({ message: STORY_COMPOSE_RETRY_REFUSED_MESSAGE }),
        );

        expect(yield* retry(BRUNO_CTX)).toStrictEqual(refused);

        yield* setCompose(storyId, "failed");

        expect(yield* retry(FABIA_CTX)).toStrictEqual(refused);
        expect(yield* retry(BRUNO_CTX)).toStrictEqual(Exit.void);
        expect(
          yield* db.story.findUnique({
            where: { id: storyId },
            select: { composeState: true, composeFailure: true },
          }),
        ).toStrictEqual({ composeState: "finding", composeFailure: null });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
