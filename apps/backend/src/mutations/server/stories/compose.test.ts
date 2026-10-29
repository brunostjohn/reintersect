import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { STORY_COMPOSE_LIMIT } from "@reintersect/zero/mutations";
import { Array, Effect, Exit } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider } from "#__test__/index";
import {
  STORY_COMPOSE_LIMIT_MESSAGE,
  storyComposeServerMutators,
} from "#mutations/server/stories/compose";
import { runStoryMutation, storyEvents, storyJobs } from "#mutations/server/stories/testFixtures";

const FIND_THREAD_JOB = "find-story-thread";

const PROMPT = "Everything about pricing";

const findThread = (storyId: string) =>
  runStoryMutation(
    storyComposeServerMutators.findThread.effect({
      args: { storyId, prompt: PROMPT },
      ctx: BRUNO_CTX,
    }),
  );

describe("[zero.server] stories.findThread", () => {
  it.live(
    "creates the composing story, asks the worker to find its thread and records no prompt text",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const storyId = createId();

        expect(yield* findThread(storyId)).toStrictEqual(Exit.void);
        expect(
          yield* db.story.findUniqueOrThrow({
            where: { id: storyId },
            select: { composeState: true, composeRequestedByMemberId: true },
          }),
        ).toStrictEqual({
          composeState: "finding",
          composeRequestedByMemberId: BRUNO_CTX.memberId,
        });
        expect(yield* storyJobs(FIND_THREAD_JOB)).toMatchObject([{ payload: { storyId } }]);
        const events = yield* storyEvents("story_thread_requested");

        expect(events).toMatchObject([
          { story_id: storyId, retry: false, prompt_length: PROMPT.length },
        ]);
        expect(JSON.stringify(events)).not.toContain(PROMPT);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    `refuses a ${STORY_COMPOSE_LIMIT + 1}th thread while ${STORY_COMPOSE_LIMIT} are in flight`,
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const storyIds = Array.makeBy(STORY_COMPOSE_LIMIT + 1, () => createId());
        const exits = yield* Effect.forEach(storyIds, findThread);

        expect(Array.takeRight(exits, 1)).toStrictEqual([
          Exit.fail(
            new InvalidArgumentException({
              message: STORY_COMPOSE_LIMIT_MESSAGE,
              argumentName: "prompt",
            }),
          ),
        ]);
        expect(yield* storyJobs(FIND_THREAD_JOB)).toHaveLength(STORY_COMPOSE_LIMIT);

        yield* db.story.update({
          where: { id: Array.headNonEmpty(storyIds) },
          data: { composeState: "failed", composeFailure: "model_failed" },
        });

        expect(yield* findThread(createId())).toStrictEqual(Exit.void);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] stories.retryCompose", () => {
  it.live(
    "sends a failed story back to the worker under a fresh job key",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const storyId = createId();

        yield* findThread(storyId);
        yield* db.story.update({
          where: { id: storyId },
          data: { composeState: "empty", composeFailure: "no_match" },
        });
        yield* Effect.sleep("2 millis");

        expect(
          yield* runStoryMutation(
            storyComposeServerMutators.retryCompose.effect({
              args: { storyId },
              ctx: BRUNO_CTX,
            }),
          ),
        ).toStrictEqual(Exit.void);

        const jobs = yield* storyJobs(FIND_THREAD_JOB);

        expect(Array.map(jobs, ({ payload }) => payload)).toStrictEqual([{ storyId }, { storyId }]);
        expect(Array.dedupe(Array.map(jobs, ({ idempotencyKey }) => idempotencyKey))).toHaveLength(
          2,
        );
        expect(yield* storyEvents("story_thread_requested")).toMatchObject([
          { story_id: storyId, retry: false },
          { story_id: storyId, retry: true },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
