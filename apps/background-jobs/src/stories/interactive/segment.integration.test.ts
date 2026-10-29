import type { StoryAgentOp } from "@reintersect/story-doc";
import type { InteractiveCollab } from "./testFixtures.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option, Order } from "effect";
import { openRouterAnswer, openRouterError } from "#stories/task/testFixtures";
import { STORY_UNDO_OP_KIND } from "./revision.ts";
import { runStoryAgentRequest } from "./run.ts";
import {
  collabWrites,
  coreNode,
  coreTexts,
  INTERACTIVE_TEST_TIMEOUT,
  LAUNCH_TEXT,
  openRouterTextStream,
  PROMPT_BLOCK_ID,
  runRecord,
  seedPairStory,
  seedRun,
  segmentDoc,
  steerDoc,
  withInteractiveWorld,
} from "./testFixtures.ts";

const INSTRUCTION = "Write about the launch";

const seedSegmentRun = (collab: InteractiveCollab) =>
  Effect.gen(function* () {
    const story = yield* seedPairStory;

    yield* collab.seed({ storyId: story.id, doc: segmentDoc(INSTRUCTION) });

    const runId = yield* seedRun({
      storyId: story.id,
      kind: "prompt",
      promptBlockId: PROMPT_BLOCK_ID,
      instruction: INSTRUCTION,
    });

    return { storyId: story.id, runId };
  });

type StreamTextOp = Extract<StoryAgentOp, { _tag: "streamText" }>;

const streamedOps = (collab: InteractiveCollab) =>
  Effect.map(collabWrites(collab), (writes) =>
    Array.flatMap(writes, ({ request }) =>
      Array.filterMap(request.ops, (op) =>
        op._tag === "streamText" ? Option.some(op) : Option.none(),
      ),
    ),
  );

const expectTypedOut = (frames: ReadonlyArray<StreamTextOp>, text: string) => {
  const lengths = Array.map(frames, (frame) => frame.text.length);

  expect(frames.length).toBeGreaterThan(1);
  expect(Array.map(frames, ({ seq }) => seq)).toStrictEqual(Array.range(1, frames.length));
  expect(Array.filter(frames, (frame) => !text.startsWith(frame.text))).toStrictEqual([]);
  expect(lengths).toStrictEqual(Array.sort(Array.dedupe(lengths), Order.number));
  expect(frames.at(-1)?.text).toBe(text);
};

const segmentEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "story_agent_segment_written");
});

const promptAttrs = (collab: InteractiveCollab, storyId: string) =>
  Effect.map(coreNode(collab, storyId, PROMPT_BLOCK_ID), (node) =>
    Option.map(node, ({ attrs, textContent }) => ({
      state: attrs.state,
      runId: attrs.runId,
      text: textContent,
    })),
  );

describe("runStoryAgentRequest /agent", () => {
  it.effect(
    "streams a cited passage into the prompt's place and keeps what undo needs",
    () =>
      withInteractiveWorld(
        () => (request) =>
          request.stream === true
            ? openRouterTextStream(["The launch moved ", "to Friday. [[a1]]"])
            : openRouterError(500),
        ({ collab }) =>
          Effect.gen(function* () {
            const db = yield* PrismaService;

            const { storyId, runId } = yield* seedSegmentRun(collab);

            yield* runStoryAgentRequest({ runId, action: "run" });

            const run = yield* runRecord(runId);
            const revision = yield* db.storyRevision.findFirstOrThrow({
              where: { storyId },
              include: { ops: true },
            });
            const [event] = yield* segmentEvents;
            const frames = yield* streamedOps(collab);

            expect(run).toMatchObject({ state: "applied", error: null });
            expect(run.segmentBlockIds).toHaveLength(1);
            expect(run.writeIds).toStrictEqual([`write:${revision.id}`]);
            expect(yield* coreTexts(collab, storyId)).toStrictEqual([
              "Launch",
              "",
              LAUNCH_TEXT,
              LAUNCH_TEXT,
              "",
            ]);
            expect(yield* promptAttrs(collab, storyId)).toStrictEqual(Option.none());
            expectTypedOut(frames, LAUNCH_TEXT);
            expect(Array.filter(frames, ({ streamId }) => streamId !== runId)).toStrictEqual([]);
            expect(frames[0]).toMatchObject({ after: { blockId: PROMPT_BLOCK_ID } });
            expect(revision).toMatchObject({
              reason: "agentPrompt",
              actorKind: "agent",
              summary: LAUNCH_TEXT,
              throughAt: null,
            });
            expect(Array.map(revision.ops, ({ opKind }) => opKind).sort()).toStrictEqual([
              "commitStream",
              "deleteBlock",
              STORY_UNDO_OP_KIND,
            ]);
            expect(event?.properties).toMatchObject({
              story_id: storyId,
              run_id: runId,
              attempt: 1,
              outcome: "written",
              sentences: 1,
              citations: 1,
              gate_kind: "story",
              voice_rewritten: false,
            });
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "holds an uncited sentence and rewrites the whole passage once",
    () =>
      withInteractiveWorld(
        () => (request) =>
          request.stream === true
            ? openRouterTextStream(["Nobody said this. ", "The launch moved to Friday. [[a1]]"])
            : openRouterAnswer(
                {
                  paragraphs: [
                    { sentences: [{ text: "The launch is now set for Friday.", cite: ["a1"] }] },
                  ],
                },
                0.02,
              ),
        ({ collab, model }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* seedSegmentRun(collab);

            yield* runStoryAgentRequest({ runId, action: "run" });

            const run = yield* runRecord(runId);

            expect(run.state).toBe("applied");
            expect(model.requests).toHaveLength(2);
            expectTypedOut(yield* streamedOps(collab), LAUNCH_TEXT);
            expect(yield* coreTexts(collab, storyId)).toStrictEqual([
              "Launch",
              "",
              LAUNCH_TEXT,
              "The launch is now set for Friday.",
              "",
            ]);
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "ends empty and gives the prompt back when nothing citable comes out",
    () =>
      withInteractiveWorld(
        () => () => openRouterTextStream([]),
        ({ collab }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* seedSegmentRun(collab);

            yield* runStoryAgentRequest({ runId, action: "run" });

            const run = yield* runRecord(runId);
            const [event] = yield* segmentEvents;

            expect(run).toMatchObject({ state: "empty", error: null });
            expect(yield* promptAttrs(collab, storyId)).toStrictEqual(
              Option.some({ state: "draft", runId: null, text: INSTRUCTION }),
            );
            expect(yield* streamedOps(collab)).toStrictEqual([]);
            expect(event?.properties).toMatchObject({ outcome: "empty", sentences: 0 });
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "fails and gives the prompt back when the model refuses the request",
    () =>
      withInteractiveWorld(
        () => () => openRouterError(400),
        ({ collab }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* seedSegmentRun(collab);

            yield* runStoryAgentRequest({ runId, action: "run" });

            const run = yield* runRecord(runId);

            expect(run).toMatchObject({ state: "failed", error: "model" });
            expect(yield* promptAttrs(collab, storyId)).toStrictEqual(
              Option.some({ state: "draft", runId: null, text: INSTRUCTION }),
            );
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "fails without calling the model when the prompt is gone",
    () =>
      withInteractiveWorld(
        () => () => openRouterTextStream(["The launch moved to Friday. [[a1]]"]),
        ({ collab, model }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* seedSegmentRun(collab);

            yield* collab.seed({ storyId, doc: steerDoc() });
            yield* runStoryAgentRequest({ runId, action: "run" });

            const run = yield* runRecord(runId);

            expect(run).toMatchObject({ state: "failed", error: "blockMissing" });
            expect(model.requests).toHaveLength(0);
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "does nothing when a finished run's job is delivered again",
    () =>
      withInteractiveWorld(
        () => () => openRouterTextStream(["The launch moved to Friday. [[a1]]"]),
        ({ collab, model }) =>
          Effect.gen(function* () {
            const { runId } = yield* seedSegmentRun(collab);

            yield* runStoryAgentRequest({ runId, action: "run" });

            const writes = (yield* collabWrites(collab)).length;

            yield* runStoryAgentRequest({ runId, action: "run" });
            yield* runStoryAgentRequest({ runId, action: "undo" });

            expect((yield* collabWrites(collab)).length).toBe(writes);
            expect(model.requests).toHaveLength(1);
            expect((yield* runRecord(runId)).state).toBe("applied");
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );
});
