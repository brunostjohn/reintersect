import type { InteractiveCollab } from "./testFixtures.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, MutableRef, Option, Order } from "effect";
import { gatherInteractiveContext, readInteractiveStory } from "./context.ts";
import { StoryInteractiveReads } from "./reads.ts";
import { failStoryAgentRequest, runStoryAgentRequest } from "./run.ts";
import { commitSegment } from "./segmentCommit.ts";
import {
  coreNode,
  INTERACTIVE_TEST_TIMEOUT,
  LAUNCH_TEXT,
  openRouterTextStream,
  PROMPT_BLOCK_ID,
  runRecord,
  seedPairStory,
  seedRun,
  segmentDoc,
  withInteractiveWorld,
} from "./testFixtures.ts";

const INSTRUCTION = "Write about the launch";

const LONG_AGO = new Date("2026-01-01T00:00:00.000Z");

const reply = () => () => openRouterTextStream([`${LAUNCH_TEXT} [[a1]]`]);

const seedPromptRun = (storyId: string) =>
  seedRun({ storyId, kind: "prompt", promptBlockId: PROMPT_BLOCK_ID, instruction: INSTRUCTION });

const revisionCount = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) => db.storyRevision.count({ where: { storyId } }));

const readsFailingOnce = () => {
  const calls = MutableRef.make(0);

  return Layer.succeed(StoryInteractiveReads, {
    prepare: () =>
      Effect.suspend(() =>
        MutableRef.getAndIncrement(calls) === 0
          ? Effect.die("story reads are down")
          : Effect.succeed({ readTools: {}, privacy: false }),
      ),
  });
};

const promptState = (collab: InteractiveCollab, storyId: string) =>
  Effect.map(
    coreNode(collab, storyId, PROMPT_BLOCK_ID),
    Option.map(({ attrs }) => attrs.state),
  );

describe("interactive run settling", () => {
  it.effect(
    "supersedes an older run still open on the same prompt and records that it was superseded",
    () =>
      withInteractiveWorld(reply, ({ collab }) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const posthog = yield* PosthogTest;

          const story = yield* seedPairStory;

          yield* collab.seed({ storyId: story.id, doc: segmentDoc(INSTRUCTION) });

          const olderId = yield* seedPromptRun(story.id);

          yield* db.storyAgentRun.update({
            where: { id: olderId },
            data: { state: "streaming", createdAt: LONG_AGO },
          });

          const runId = yield* seedPromptRun(story.id);

          yield* runStoryAgentRequest({ runId, action: "run" });

          const written = Array.filter(
            yield* posthog.getCapturedEvents,
            ({ event }) => event === "story_agent_segment_written",
          );

          expect((yield* runRecord(runId)).state).toBe("applied");
          expect((yield* runRecord(olderId)).state).toBe("superseded");
          expect(
            Array.sort(
              Array.map(written, ({ properties }) => String(properties?.outcome)),
              Order.string,
            ),
          ).toStrictEqual(["superseded", "written"]);
          expect(written).toContainEqual(
            expect.objectContaining({
              properties: expect.objectContaining({ run_id: olderId, outcome: "superseded" }),
            }),
          );
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "writes no revision when the run moved on before its passage committed",
    () =>
      withInteractiveWorld(reply, ({ collab }) =>
        Effect.gen(function* () {
          const story = yield* seedPairStory;

          yield* collab.seed({ storyId: story.id, doc: segmentDoc(INSTRUCTION) });

          const runId = yield* seedPromptRun(story.id);
          const read = yield* readInteractiveStory({
            organizationId: REINTERSECT_ORG_ID,
            storyId: story.id,
            gate: null,
          });
          const context = yield* gatherInteractiveContext(read);

          const outcome = yield* commitSegment({
            run: yield* runRecord(runId),
            gate: null,
            audience: read.facts.audience,
            promptBlockId: PROMPT_BLOCK_ID,
            askedHash: "stale-hash",
            ctx: context.ctx,
            paragraphs: [{ sentences: [{ text: LAUNCH_TEXT, cite: ["a1"] }] }],
            firstTextAt: Option.none(),
            voiceRewritten: false,
            call: {
              model: "test-model",
              promptVersion: "test",
              costUsd: null,
              latencyMs: 1,
              steps: 1,
              toolCalls: 0,
              repaired: false,
            },
          });

          expect(outcome._tag).toBe("Stopped");
          expect((yield* runRecord(runId)).state).toBe("queued");
          expect(yield* revisionCount(story.id)).toBe(0);
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "hands a run that hit an unexpected failure back to the queue so its next attempt can finish",
    () =>
      withInteractiveWorld(reply, ({ collab }) =>
        Effect.gen(function* () {
          const story = yield* seedPairStory;

          yield* collab.seed({ storyId: story.id, doc: segmentDoc(INSTRUCTION) });

          const runId = yield* seedPromptRun(story.id);
          const attempt = runStoryAgentRequest({ runId, action: "run" }).pipe(
            Effect.provide(readsFailingOnce()),
          );

          const first = yield* Effect.exit(attempt);
          const between = yield* runRecord(runId);
          const promptBetween = yield* promptState(collab, story.id);

          expect(Exit.isFailure(first)).toBe(true);
          expect(between.state).toBe("queued");
          expect(promptBetween).toStrictEqual(Option.some("draft"));

          yield* runStoryAgentRequest({ runId, action: "run" });

          expect((yield* runRecord(runId)).state).toBe("applied");
          expect(yield* revisionCount(story.id)).toBe(1);
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "abandons the run only once its last attempt has failed",
    () =>
      withInteractiveWorld(reply, ({ collab }) =>
        Effect.gen(function* () {
          const story = yield* seedPairStory;

          yield* collab.seed({ storyId: story.id, doc: segmentDoc(INSTRUCTION) });

          const runId = yield* seedPromptRun(story.id);

          yield* Effect.exit(
            runStoryAgentRequest({ runId, action: "run" }).pipe(Effect.provide(readsFailingOnce())),
          );
          yield* failStoryAgentRequest({ runId, action: "run" });

          expect(yield* runRecord(runId)).toMatchObject({ state: "failed", error: "abandoned" });
          expect(yield* promptState(collab, story.id)).toStrictEqual(Option.some("draft"));
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );
});
