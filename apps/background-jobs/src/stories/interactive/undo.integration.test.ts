import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { InteractiveCollab } from "./testFixtures.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { runStoryAgentRequest } from "./run.ts";
import { STORY_RETRY_TEMPERATURE } from "./segment.ts";
import {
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
  withInteractiveWorld,
} from "./testFixtures.ts";

const INSTRUCTION = "Write about the launch";

const RETRY_TEXT = "Friday is the new launch day.";

const replies = () => (_request: unknown, index: number) =>
  openRouterTextStream([index === 0 ? `${LAUNCH_TEXT} [[a1]]` : `${RETRY_TEXT} [[a1]]`]);

const writeSegment = (collab: InteractiveCollab) =>
  Effect.gen(function* () {
    const story = yield* seedPairStory;

    yield* collab.seed({ storyId: story.id, doc: segmentDoc(INSTRUCTION) });

    const runId = yield* seedRun({
      storyId: story.id,
      kind: "prompt",
      promptBlockId: PROMPT_BLOCK_ID,
      instruction: INSTRUCTION,
    });

    yield* runStoryAgentRequest({ runId, action: "run" });

    const [segmentBlockId] = (yield* runRecord(runId)).segmentBlockIds;

    return { storyId: story.id, runId, segmentBlockId: segmentBlockId ?? "" };
  });

interface EditBlockOptions {
  readonly collab: InteractiveCollab;
  readonly storyId: string;
  readonly blockId: string;
  readonly value: string;
}

const editBlock = ({ collab, storyId, blockId, value }: EditBlockOptions) =>
  Effect.gen(function* () {
    const core = Option.getOrThrow(yield* collab.core(storyId));
    const doc: StoryNodeJson = core.toJSON();

    yield* collab.seed({
      storyId,
      doc: {
        ...doc,
        content: Array.map(doc.content ?? [], (node) =>
          node.attrs?.blockId === blockId ? paragraph(blockId, text(value)) : node,
        ),
      },
    });
  });

const requestUndo = (runId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyAgentRun.update({ where: { id: runId }, data: { undoRequestedAt: new Date() } }),
  );

const undoEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "story_run_undone");
});

describe("runStoryAgentRequest Undo", () => {
  it.effect(
    "takes the passage out, gives the prompt back and drops the revision",
    () =>
      withInteractiveWorld(replies, ({ collab }) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const { storyId, runId } = yield* writeSegment(collab);

          yield* requestUndo(runId);
          yield* runStoryAgentRequest({ runId, action: "undo" });

          const prompt = yield* coreNode(collab, storyId, PROMPT_BLOCK_ID);
          const steer = yield* db.storySteer.findFirstOrThrow({ where: { runId } });
          const [event] = yield* undoEvents;

          expect((yield* runRecord(runId)).state).toBe("undone");
          expect(yield* coreTexts(collab, storyId)).toStrictEqual([
            "Launch",
            "",
            LAUNCH_TEXT,
            INSTRUCTION,
            "",
          ]);
          expect(Option.map(prompt, ({ attrs }) => attrs.state)).toStrictEqual(
            Option.some("draft"),
          );
          expect(yield* db.storyRevision.count({ where: { storyId } })).toBe(0);
          expect(steer.outcome).toBe("undone");
          expect(event?.properties).toMatchObject({
            run_id: runId,
            kind: "prompt",
            outcome: "undone",
          });
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "leaves an edited passage alone and reports the conflict",
    () =>
      withInteractiveWorld(replies, ({ collab }) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const { storyId, runId, segmentBlockId } = yield* writeSegment(collab);

          yield* editBlock({
            collab,
            storyId,
            blockId: segmentBlockId,
            value: "Someone edited this.",
          });
          yield* requestUndo(runId);
          yield* runStoryAgentRequest({ runId, action: "undo" });

          const [event] = yield* undoEvents;

          expect((yield* runRecord(runId)).state).toBe("undoConflict");
          expect(yield* coreTexts(collab, storyId)).toContain("Someone edited this.");
          expect(yield* db.storyRevision.count({ where: { storyId } })).toBe(1);
          expect(event?.properties).toMatchObject({ outcome: "conflict" });
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );
});

describe("runStoryAgentRequest Try again", () => {
  it.effect(
    "takes the last attempt out, then writes a new one hotter and with the old answer in view",
    () =>
      withInteractiveWorld(replies, ({ collab, model }) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const { storyId, runId } = yield* writeSegment(collab);
          const retryId = yield* seedRun({
            storyId,
            kind: "prompt",
            promptBlockId: PROMPT_BLOCK_ID,
            instruction: INSTRUCTION,
            retryOfRunId: runId,
            attempt: 2,
          });

          yield* runStoryAgentRequest({ runId: retryId, action: "run" });

          const [, retried] = model.requests;

          expect((yield* runRecord(retryId)).state).toBe("applied");
          expect((yield* runRecord(runId)).state).toBe("superseded");
          expect(yield* coreTexts(collab, storyId)).toStrictEqual([
            "Launch",
            "",
            LAUNCH_TEXT,
            RETRY_TEXT,
            "",
          ]);
          expect(retried?.temperature).toBe(STORY_RETRY_TEMPERATURE);
          expect(JSON.stringify(retried?.messages)).toContain("<previous_answer>");
          expect(yield* db.storyRevision.count({ where: { storyId } })).toBe(1);
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "fails without writing when the last attempt was edited since",
    () =>
      withInteractiveWorld(replies, ({ collab, model }) =>
        Effect.gen(function* () {
          const { storyId, runId, segmentBlockId } = yield* writeSegment(collab);

          yield* editBlock({
            collab,
            storyId,
            blockId: segmentBlockId,
            value: "Someone edited this.",
          });

          const retryId = yield* seedRun({
            storyId,
            kind: "prompt",
            promptBlockId: PROMPT_BLOCK_ID,
            instruction: INSTRUCTION,
            retryOfRunId: runId,
            attempt: 2,
          });

          yield* runStoryAgentRequest({ runId: retryId, action: "run" });

          expect(yield* runRecord(retryId)).toMatchObject({ state: "failed", error: "conflict" });
          expect((yield* runRecord(runId)).state).toBe("applied");
          expect(yield* coreTexts(collab, storyId)).toContain("Someone edited this.");
          expect(model.requests).toHaveLength(1);
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );
});
