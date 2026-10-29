import type { StoryCitationRef, StoryGate } from "@reintersect/effect/schema";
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
  decisionSourceKey,
  pairStoryGate,
} from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Order } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  EVERYONE_PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
  TIE_B_CIRCLE_ID,
} from "#stories/access/testFixtures";
import { publishDecision } from "#stories/assign/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { runRegate } from "./run.ts";
import { makeCirclePrivate, seedRegateStory, sourceGateOf } from "./testFixtures.ts";

const DerivedTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const STORY_ID = "story-regate-derived";

const CIRCLE_GATE = circleStoryGate(PUBLIC_CIRCLE_ID);

const DECIDED_AT = new Date("2026-10-20T09:00:00.000Z");

interface RevisionFixture {
  readonly summary: string;
  readonly gate: StoryGate | null;
  readonly evidence: ReadonlyArray<StoryCitationRef>;
}

const seedRevision = Effect.fn("test.regate.seedRevision")(function* ({
  summary,
  gate,
  evidence,
}: RevisionFixture) {
  const db = yield* PrismaService;

  yield* db.storyRevision.create({
    data: {
      storyId: STORY_ID,
      actorKind: "agent",
      reason: "scheduled",
      summary,
      ...gateColumns(gate),
      ops: {
        create: [
          { storyId: STORY_ID, blockId: "p1", opKind: "AddParagraph", evidence: [...evidence] },
        ],
      },
    },
  });
});

const seedBrief = (memberId: string, postIds: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberStoryBrief.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        memberId,
        signatureKey: `regate-${memberId}`,
        windowEndedAt: DECIDED_AT,
        status: "ready",
        sentences: Array.map(postIds, (id, index) => ({
          section: "direction" as const,
          text: `Line ${index}.`,
          storyIds: [STORY_ID],
          sources: [{ kind: "conversation" as const, id }],
          gates: [],
          accessGates: [],
        })),
      },
    }),
  );

const briefTexts = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.map(
      db.memberStoryBrief.findFirstOrThrow({
        where: { memberId, signatureKey: `regate-${memberId}` },
        select: { sentences: true },
      }),
      ({ sentences }) => Array.map(sentences, ({ text }) => text),
    ),
  );

describe("runRegate derived copies", () => {
  it.effect(
    "narrows revisions, phase reasons, briefs and moment titles written from a source that went private",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
        const replyId = `${postId}-reply`;
        const decided = yield* publishDecision({
          postId,
          title: "Ship Friday",
          createdAt: DECIDED_AT,
        });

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
            {
              kind: "decision",
              sourceKey: decisionSourceKey(decided),
              entityId: decided,
              gate: null,
              momentTitle: "Ship Friday",
            },
          ],
          citations: [],
        });
        yield* Effect.forEach(
          [
            { summary: "Fabia agreed.", gate: null, evidence: [{ kind: "reply", id: replyId }] },
            { summary: "Unrelated.", gate: null, evidence: [{ kind: "reply", id: "elsewhere" }] },
            {
              summary: "Between us.",
              gate: pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
              evidence: [{ kind: "conversation", id: postId }],
            },
            {
              summary: "Austin's view.",
              gate: circleStoryGate(TIE_B_CIRCLE_ID),
              evidence: [{ kind: "decision", id: decided }],
            },
            {
              summary: "Everyone's view.",
              gate: circleStoryGate(EVERYONE_PRIVATE_CIRCLE_ID),
              evidence: [{ kind: "reply", id: replyId }],
            },
          ] satisfies ReadonlyArray<RevisionFixture>,
          seedRevision,
        );
        yield* db.storyPhaseChange.createMany({
          data: [
            {
              storyId: STORY_ID,
              phase: "doing",
              source: "machine",
              why: "Fabia agreed.",
              evidence: [{ kind: "reply", id: replyId }],
              at: DECIDED_AT,
            },
            {
              storyId: STORY_ID,
              phase: "waiting",
              source: "machine",
              why: "Kept.",
              evidence: [{ kind: "decision", id: "other-decision" }],
              at: DECIDED_AT,
            },
          ],
        });
        yield* db.story.update({
          where: { id: STORY_ID },
          data: {
            waitingOnPersonIds: ["person-outside"],
            waitingOnProbablePersonIds: ["person-outside"],
          },
        });
        yield* seedBrief(BRUNO_MEMBER_ID, [postId, "other-post"]);
        yield* seedBrief(AUSTIN_MEMBER_ID, [postId, "other-post"]);
        yield* db.teamMember.deleteMany({
          where: { teamId: PUBLIC_CIRCLE_ID, memberId: AUSTIN_MEMBER_ID },
        });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "circle", teamId: PUBLIC_CIRCLE_ID },
          requestKey: "regate-derived-1",
        }).pipe(Effect.provide(memory.layer));

        const revisions = yield* db.storyRevision.findMany({
          where: { storyId: STORY_ID },
          select: { summary: true, gateKey: true },
        });
        const phaseChanges = yield* db.storyPhaseChange.findMany({
          where: { storyId: STORY_ID },
          select: { phase: true, why: true },
        });
        const moment = yield* db.storySource.findUniqueOrThrow({
          where: {
            storyId_sourceKey: { storyId: STORY_ID, sourceKey: decisionSourceKey(decided) },
          },
          select: { gateKey: true, momentTitle: true },
        });

        const revisionKeys = Array.map(
          revisions,
          ({ summary, gateKey }) => `${gateKey}|${summary}`,
        );

        expect(Array.sort(revisionKeys, Order.string)).toStrictEqual(
          Array.sort(
            [
              `${CIRCLE_GATE}|Fabia agreed.`,
              "story|Unrelated.",
              `${pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)}|Between us.`,
              `${circleStoryGate(TIE_B_CIRCLE_ID)}|`,
              `${CIRCLE_GATE}|Everyone's view.`,
            ],
            Order.string,
          ),
        );
        expect(
          Array.sort(
            Array.map(phaseChanges, ({ phase, why }) => `${phase}|${why ?? ""}`),
            Order.string,
          ),
        ).toStrictEqual(["doing|", "waiting|Kept."]);
        expect(yield* briefTexts(BRUNO_MEMBER_ID)).toStrictEqual(["Line 0.", "Line 1."]);
        expect(yield* briefTexts(AUSTIN_MEMBER_ID)).toStrictEqual(["Line 1."]);
        expect(moment).toStrictEqual({ gateKey: CIRCLE_GATE, momentTitle: "Ship Friday" });
        expect(
          yield* db.story.findUniqueOrThrow({
            where: { id: STORY_ID },
            select: { waitingOnPersonIds: true, waitingOnProbablePersonIds: true },
          }),
        ).toStrictEqual({ waitingOnPersonIds: [], waitingOnProbablePersonIds: [] });
        expect(yield* sourceGateOf(STORY_ID, conversationSourceKey(postId))).toMatchObject({
          gateKey: CIRCLE_GATE,
        });
        expect(yield* memory.requests).toStrictEqual([]);
      }).pipe(Effect.provide(DerivedTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
