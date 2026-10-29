import type { StoryGate } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  circleStoryGate,
  conversationSourceKey,
  memberStoryGate,
  pairStoryGate,
  STORY_UNGATED_KEY,
} from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
  TIE_B_CIRCLE_ID,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { runRegate } from "./run.ts";
import { STORY_GUIDANCE_REGATE_REASON } from "./steers.ts";
import { makeCirclePrivate, seedRegateStory } from "./testFixtures.ts";

const SteersTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const STORY_ID = "story-regate-steers";

const CIRCLE_GATE = circleStoryGate(PUBLIC_CIRCLE_ID);

const AUSTIN_ONLY = circleStoryGate(TIE_B_CIRCLE_ID);

const BRUNO_AND_FABIA = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

interface SteerFixture {
  readonly id: string;
  readonly blockId: string;
  readonly gateKey: string;
  readonly memberId: string;
}

interface GuidanceFixture {
  readonly id: string;
  readonly gate: StoryGate | null;
  readonly authorMemberId: string | null;
  readonly steerIds: ReadonlyArray<string>;
}

const STEERS: ReadonlyArray<SteerFixture> = [
  { id: "steer-ungated", blockId: "p1", gateKey: STORY_UNGATED_KEY, memberId: FABIA_MEMBER_ID },
  { id: "steer-pair", blockId: "p1", gateKey: BRUNO_AND_FABIA, memberId: FABIA_MEMBER_ID },
  { id: "steer-austin", blockId: "p1", gateKey: AUSTIN_ONLY, memberId: AUSTIN_MEMBER_ID },
  { id: "steer-elsewhere", blockId: "p9", gateKey: STORY_UNGATED_KEY, memberId: FABIA_MEMBER_ID },
];

const GUIDANCE: ReadonlyArray<GuidanceFixture> = [
  { id: "line-agent", gate: null, authorMemberId: null, steerIds: ["steer-ungated"] },
  {
    id: "line-person",
    gate: AUSTIN_ONLY,
    authorMemberId: BRUNO_MEMBER_ID,
    steerIds: ["steer-austin"],
  },
  {
    id: "line-agent-stranded",
    gate: AUSTIN_ONLY,
    authorMemberId: null,
    steerIds: ["steer-ungated"],
  },
  { id: "line-elsewhere", gate: null, authorMemberId: null, steerIds: ["steer-elsewhere"] },
];

const seedSteering = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.storySteer.createMany({
    data: Array.map(STEERS, ({ id, blockId, gateKey, memberId }) => ({
      id,
      organizationId: REINTERSECT_ORG_ID,
      storyId: STORY_ID,
      kind: "edit" as const,
      blockId,
      gateKey,
      memberId,
      beforeText: "Ship Friday.",
      afterText: "Ship Friday, Fabia says.",
    })),
  });
  yield* db.storyGuidance.createMany({
    data: Array.map(GUIDANCE, ({ id, gate, authorMemberId, steerIds }) => ({
      id,
      organizationId: REINTERSECT_ORG_ID,
      storyId: STORY_ID,
      ...gateColumns(gate),
      kind: "instruction" as const,
      text: "Say who agreed.",
      authorKind: authorMemberId === null ? ("agent" as const) : ("person" as const),
      authorMemberId,
      steerIds: [...steerIds],
    })),
  });
});

describe("runRegate steering", () => {
  it.effect(
    "moves steers and guidance drawn from a source that went private to a gate its readers pass",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
        const replyId = `${postId}-reply`;

        yield* db.teamMessageBoardPostComment.create({
          data: { id: replyId, postId, authorId: FABIA_MEMBER_ID, content: textDocument("Yes.") },
        });
        yield* seedRegateStory({
          storyId: STORY_ID,
          sources: [
            {
              kind: "conversation",
              sourceKey: conversationSourceKey(postId),
              entityId: postId,
              gate: null,
            },
          ],
          citations: [["p1", "chatMessage", replyId]],
        });
        yield* seedSteering;
        yield* db.teamMember.deleteMany({
          where: { teamId: PUBLIC_CIRCLE_ID, memberId: AUSTIN_MEMBER_ID },
        });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "circle", teamId: PUBLIC_CIRCLE_ID },
          requestKey: "regate-steers-1",
        }).pipe(Effect.provide(memory.layer));

        const steers = yield* db.storySteer.findMany({
          where: { storyId: STORY_ID },
          orderBy: { id: "asc" },
          select: { id: true, gateKey: true, beforeText: true },
        });
        const guidance = yield* db.storyGuidance.findMany({
          where: { storyId: STORY_ID },
          orderBy: { id: "asc" },
          select: { id: true, gateKey: true, status: true, retiredReason: true, text: true },
        });

        expect(steers).toStrictEqual([
          {
            id: "steer-austin",
            gateKey: memberStoryGate(AUSTIN_MEMBER_ID),
            beforeText: "Ship Friday.",
          },
          { id: "steer-elsewhere", gateKey: STORY_UNGATED_KEY, beforeText: "Ship Friday." },
          { id: "steer-pair", gateKey: BRUNO_AND_FABIA, beforeText: "Ship Friday." },
          { id: "steer-ungated", gateKey: CIRCLE_GATE, beforeText: "Ship Friday." },
        ]);
        expect(guidance).toStrictEqual([
          {
            id: "line-agent",
            gateKey: CIRCLE_GATE,
            status: "active",
            retiredReason: null,
            text: "Say who agreed.",
          },
          {
            id: "line-agent-stranded",
            gateKey: AUSTIN_ONLY,
            status: "retired",
            retiredReason: STORY_GUIDANCE_REGATE_REASON,
            text: "Say who agreed.",
          },
          {
            id: "line-elsewhere",
            gateKey: STORY_UNGATED_KEY,
            status: "active",
            retiredReason: null,
            text: "Say who agreed.",
          },
          {
            id: "line-person",
            gateKey: memberStoryGate(BRUNO_MEMBER_ID),
            status: "active",
            retiredReason: null,
            text: "Say who agreed.",
          },
        ]);
      }).pipe(Effect.provide(SteersTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
