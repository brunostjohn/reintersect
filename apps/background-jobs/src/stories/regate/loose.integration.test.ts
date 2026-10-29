import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { regateWriteId } from "./doc.ts";
import { runRegate } from "./run.ts";
import { makeCirclePrivate, seedRegateStory } from "./testFixtures.ts";

const LooseTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const STORY_ID = "story-regate-loose";

const REQUEST_KEY = "regate-loose-1";

const CIRCLE_GATE = circleStoryGate(PUBLIC_CIRCLE_ID);

const LOOSE_PUBLIC_ID = "regate-loose-public";

const LOOSE_PRIVATE_ID = "regate-loose-private";

describe("runRegate loose circle messages", () => {
  it.effect(
    "narrows story text cited from a circle's messages that sit in no conversation, and any other uncovered citation of the same story",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;
        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: LOOSE_PUBLIC_ID,
              teamId: PUBLIC_CIRCLE_ID,
              authorId: FABIA_MEMBER_ID,
              content: textDocument("Friday works."),
            },
            {
              id: LOOSE_PRIVATE_ID,
              teamId: PRIVATE_CIRCLE_ID,
              authorId: FABIA_MEMBER_ID,
              content: textDocument("Not this one."),
            },
          ],
        });
        yield* seedRegateStory({
          storyId: STORY_ID,
          sources: [],
          citations: [
            ["p1", "chatMessage", LOOSE_PUBLIC_ID],
            ["p2", "chatMessage", LOOSE_PRIVATE_ID],
          ],
        });
        yield* memory.seed({
          storyId: STORY_ID,
          doc: storyDocJson(
            "Launch",
            paragraph("p1", text("Friday works.")),
            paragraph("p2", text("Elsewhere.")),
          ),
        });
        yield* db.storyPhaseChange.create({
          data: {
            storyId: STORY_ID,
            phase: "doing",
            source: "machine",
            why: "Fabia said Friday works.",
            evidence: [{ kind: "message", id: LOOSE_PUBLIC_ID }],
            at: new Date("2026-10-20T09:00:00.000Z"),
          },
        });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "circle", teamId: PUBLIC_CIRCLE_ID },
          requestKey: REQUEST_KEY,
        }).pipe(Effect.provide(memory.layer));

        const writes = Array.filter(yield* memory.requests, ({ _tag }) => _tag === "write");
        const phaseChange = yield* db.storyPhaseChange.findFirstOrThrow({
          where: { storyId: STORY_ID },
          select: { why: true },
        });

        expect(writes).toMatchObject([
          {
            storyId: STORY_ID,
            request: {
              origin: {
                kind: "agent",
                writeId: regateWriteId({
                  storyId: STORY_ID,
                  requestKey: REQUEST_KEY,
                  step: "gate",
                  gate: CIRCLE_GATE,
                  blockIds: ["p1"],
                }),
              },
              ops: [{ _tag: "gateContent", blockIds: ["p1"], ranges: [], gate: CIRCLE_GATE }],
            },
          },
          {
            storyId: STORY_ID,
            request: {
              ops: [
                {
                  _tag: "gateContent",
                  blockIds: ["p2"],
                  ranges: [],
                  gate: circleStoryGate(PRIVATE_CIRCLE_ID),
                },
              ],
            },
          },
        ]);
        expect(phaseChange).toStrictEqual({ why: null });
      }).pipe(Effect.provide(LooseTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
