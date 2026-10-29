import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { RetractMemoriesDefinition } from "#jobDefinitions/retractMemories";
import {
  linkParagraph,
  linkProse,
  linkText,
  revalidatedLinks,
  seedStoryPublicLink,
  sharedPayload,
} from "#publicLinks/storyLinkFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CHAT_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { purgeWriteId } from "./refs.ts";
import { runEvidencePurge } from "./run.ts";

const PurgeTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const STORY_ID = "story-purge-run";

const UNTOUCHED_STORY_ID = "story-purge-untouched";

const REPLY_ID = "purge-run-reply";

const POST_ID = "purge-run-post";

const PAYLOAD_REFS = [
  { kind: "chatMessage", id: REPLY_ID },
  { kind: "conversation", id: POST_ID },
] as const;

const cited = (value: string, ref: string) =>
  text(value, { type: "provenance", attrs: { sources: [{ kind: "reply", ref, quote: "Ship" }] } });

const agentRun = (messageIds: ReadonlyArray<string>): StoryNodeJson => ({
  type: STORY_NODE.messageRun,
  attrs: {
    blockId: "run1",
    source: { kind: "agentChat", conversationId: PRIVATE_CHAT_ID },
    messageIds,
  },
});

const referenceBlock = (blockId: string, identifier: string): StoryNodeJson => ({
  type: "referenceBlock",
  attrs: {
    blockId,
    provider: "reintersect",
    identifier,
    url: `https://app.reintersect.com/reference/${identifier}`,
    title: "Launch thread",
  },
});

interface SeedPassageReactionOptions {
  readonly emoji: string;
  readonly blockId: string;
  readonly exact: string;
}

const seedPassageReaction = Effect.fn("test.purge.seedPassageReaction")(function* ({
  emoji,
  blockId,
  exact,
}: SeedPassageReactionOptions) {
  const db = yield* PrismaService;

  return yield* db.storyReaction.create({
    data: {
      storyId: STORY_ID,
      memberId: BRUNO_MEMBER_ID,
      emoji,
      anchor: { blockId, exact, prefix: "", suffix: "", start: 0 },
      anchorKey: `${blockId}:0:${exact}`,
    },
    select: { id: true },
  });
});

interface SeedStoryOptions {
  readonly storyId: string;
  readonly citations: ReadonlyArray<readonly [string, string, string]>;
}

const seedStory = Effect.fn("test.purge.seedStory")(function* ({
  storyId,
  citations,
}: SeedStoryOptions) {
  const db = yield* PrismaService;

  yield* db.story.create({
    data: {
      id: storyId,
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
      title: "Launch",
      whereStands: "Shipping Friday.",
      whereStandsSources: [{ kind: "reply", id: REPLY_ID }],
    },
  });
  yield* db.storyDoc.create({
    data: { storyId, secretSalt: "salt", lensVersion: 1, schemaFingerprint: "test" },
  });
  yield* db.storyCitation.createMany({
    data: Array.map(citations, ([blockId, refKind, refId]) => ({
      organizationId: REINTERSECT_ORG_ID,
      storyId,
      blockId,
      refKind,
      refId,
    })),
  });
});

const seedRevisionAndBrief = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.storyRevision.create({
    data: {
      storyId: STORY_ID,
      actorKind: "agent",
      reason: "scheduled",
      summary: "Wrote the plan",
      ops: {
        create: [
          {
            storyId: STORY_ID,
            blockId: "p1",
            opKind: "AddParagraph",
            evidence: [
              { kind: "reply", id: REPLY_ID },
              { kind: "decision", id: "purge-run-decision" },
            ],
          },
        ],
      },
    },
  });
  yield* db.storyPhaseChange.createMany({
    data: [
      {
        storyId: STORY_ID,
        phase: "doing",
        fromPhase: "discussing",
        source: "machine",
        why: "They agreed to ship Friday.",
        evidence: [
          { kind: "reply", id: REPLY_ID },
          { kind: "decision", id: "purge-run-decision" },
        ],
        at: new Date("2026-10-19T09:00:00.000Z"),
      },
      {
        storyId: STORY_ID,
        phase: "waiting",
        fromPhase: "doing",
        source: "machine",
        why: "Waiting on the audit.",
        evidence: [{ kind: "decision", id: "purge-run-decision" }],
        at: new Date("2026-10-20T09:00:00.000Z"),
      },
    ],
  });
  yield* db.memberStoryBrief.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      memberId: BRUNO_MEMBER_ID,
      signatureKey: "purge-run",
      windowEndedAt: new Date("2026-10-20T09:00:00.000Z"),
      status: "ready",
      sentences: [
        {
          section: "direction",
          text: "Launch moved.",
          storyIds: [STORY_ID],
          sources: [{ kind: "conversation", id: POST_ID }],
          gates: [],
          accessGates: [],
        },
        {
          section: "direction",
          text: "Audit first.",
          storyIds: [],
          sources: [{ kind: "decision", id: "d1" }],
          gates: [],
          accessGates: [],
        },
        {
          section: "direction",
          text: "Launch slipped a week.",
          storyIds: [STORY_ID],
          sources: [{ kind: "story", id: STORY_ID }],
          gates: [],
          accessGates: [],
        },
        {
          section: "direction",
          text: "The decision stands.",
          storyIds: [STORY_ID],
          sources: [
            { kind: "story", id: STORY_ID },
            { kind: "decision", id: "d2" },
          ],
          gates: [],
          accessGates: [],
        },
        {
          section: "direction",
          text: "Hiring is on track.",
          storyIds: [UNTOUCHED_STORY_ID],
          sources: [{ kind: "story", id: UNTOUCHED_STORY_ID }],
          gates: [],
          accessGates: [],
        },
      ],
    },
  });
});

interface SeedSteerMemoryOptions {
  readonly steerId: string;
  readonly blockId: string;
}

const seedSteerMemory = Effect.fn("test.purge.seedSteerMemory")(function* ({
  steerId,
  blockId,
}: SeedSteerMemoryOptions) {
  const db = yield* PrismaService;

  yield* db.storySteer.create({
    data: {
      id: steerId,
      organizationId: REINTERSECT_ORG_ID,
      storyId: STORY_ID,
      kind: "edit",
      blockId,
    },
  });

  const memory = yield* db.agentMemory.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "knowledge",
      text: `Launch: what ${steerId} says.`,
      contentHash: `purge-run-${steerId}`,
      provenance: {
        create: {
          sourceKind: "storyEdit",
          sourceKey: `storyEdit:${steerId}`,
          storyId: STORY_ID,
          storySteerId: steerId,
          observedAt: new Date("2026-10-20T09:00:00.000Z"),
        },
      },
      storyFacts: { create: { storyId: STORY_ID } },
    },
    select: { id: true },
  });

  return memory.id;
});

describe("runEvidencePurge", () => {
  it.effect("refreshes the public page of a shared story that cited the deleted message", () =>
    Effect.gen(function* () {
      const memory = yield* makeStoryCollabClientMemory;

      yield* seedStory({ storyId: STORY_ID, citations: [["p1", "chatMessage", REPLY_ID]] });
      yield* memory.seed({
        storyId: STORY_ID,
        doc: storyDocJson(
          "Launch",
          paragraph("p1", cited("Ship Friday.", REPLY_ID)),
          paragraph("p2", text("Booked the room.")),
        ),
      });

      const { token } = yield* seedStoryPublicLink({
        storyId: STORY_ID,
        payload: sharedPayload([
          linkProse("p2", linkParagraph("p2", linkText("Booked the room."))),
        ]),
      });

      yield* runEvidencePurge({
        organizationId: REINTERSECT_ORG_ID,
        refs: [{ kind: "chatMessage", id: REPLY_ID }],
      }).pipe(Effect.provide(memory.layer));

      const reads = Array.filter(yield* memory.requests, ({ _tag }) => _tag === "read");

      expect(yield* revalidatedLinks).toStrictEqual([[{ kind: "story", token }]]);
      expect(reads).toMatchObject([
        { storyId: STORY_ID, request: { gates: null } },
        { storyId: STORY_ID, request: { gates: [] } },
      ]);
    }).pipe(Effect.provide(PurgeTestLayer)),
  );

  it.effect("retires memories from steers on a passage that cited the deleted message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const memory = yield* makeStoryCollabClientMemory;

      yield* seedStory({ storyId: STORY_ID, citations: [["p1", "chatMessage", REPLY_ID]] });

      const besideDeleted = yield* seedSteerMemory({
        steerId: "purge-run-steer-p1",
        blockId: "p1",
      });
      const elsewhere = yield* seedSteerMemory({ steerId: "purge-run-steer-p2", blockId: "p2" });

      yield* runEvidencePurge({
        organizationId: REINTERSECT_ORG_ID,
        refs: [{ kind: "chatMessage", id: REPLY_ID }],
      }).pipe(Effect.provide(memory.layer));

      const retirements = yield* scheduledStoryJobs(
        "retract-memories",
        RetractMemoriesDefinition.payload,
      );
      const facts = yield* db.storyMemoryFact.findMany({ select: { memoryId: true } });

      expect(Array.map(retirements, ({ payload }) => payload)).toStrictEqual([
        { organizationId: REINTERSECT_ORG_ID, memoryIds: [besideDeleted] },
      ]);
      expect(Array.map(facts, ({ memoryId }) => memoryId)).toStrictEqual([elsewhere]);
    }).pipe(Effect.provide(PurgeTestLayer)),
  );

  it.effect("removes deleted evidence from the doc and every row that copied it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const memory = yield* makeStoryCollabClientMemory;

      yield* seedStory({
        storyId: STORY_ID,
        citations: [
          ["p1", "chatMessage", REPLY_ID],
          ["rb1", "conversation", POST_ID],
        ],
      });
      yield* seedRevisionAndBrief;
      yield* memory.seed({
        storyId: STORY_ID,
        doc: storyDocJson(
          "Launch",
          paragraph("p1", cited("Ship Friday.", REPLY_ID)),
          referenceBlock("rb1", `post:${POST_ID}`),
        ),
      });

      const onShip = yield* seedPassageReaction({ emoji: "👍", blockId: "p1", exact: "Ship" });

      yield* seedPassageReaction({ emoji: "👀", blockId: "rb1", exact: "Launch thread" });

      yield* runEvidencePurge({ organizationId: REINTERSECT_ORG_ID, refs: PAYLOAD_REFS }).pipe(
        Effect.provide(memory.layer),
      );

      const requests = yield* memory.requests;
      const core = yield* memory.core(STORY_ID);
      const reactions = yield* db.storyReaction.findMany({
        where: { storyId: STORY_ID },
        select: { id: true },
      });
      const story = yield* db.story.findUniqueOrThrow({
        where: { id: STORY_ID },
        select: { whereStands: true, whereStandsSources: true },
      });
      const ops = yield* db.storyRevisionOp.findMany({
        where: { storyId: STORY_ID },
        select: { evidence: true },
      });
      const revisions = yield* db.storyRevision.findMany({
        where: { storyId: STORY_ID },
        select: { summary: true },
      });
      const phaseChanges = yield* db.storyPhaseChange.findMany({
        where: { storyId: STORY_ID },
        orderBy: { at: "asc" },
        select: { why: true, evidence: true },
      });
      const brief = yield* db.memberStoryBrief.findFirstOrThrow({
        where: { signatureKey: "purge-run" },
        select: { sentences: true },
      });
      const writes = yield* scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

      expect(requests).toMatchObject([
        { _tag: "read", storyId: STORY_ID },
        {
          _tag: "write",
          storyId: STORY_ID,
          request: {
            origin: {
              kind: "purge",
              writeId: purgeWriteId({
                storyId: STORY_ID,
                refs: PAYLOAD_REFS,
                restartKey: undefined,
              }),
            },
            ops: [{ _tag: "purgeEvidence", refs: PAYLOAD_REFS }],
            durability: "persisted",
          },
        },
      ]);
      expect(
        Option.map(core, (doc) => JSON.stringify(doc.toJSON()).includes(REPLY_ID)),
      ).toStrictEqual(Option.some(false));
      expect(story).toStrictEqual({ whereStands: null, whereStandsSources: null });
      expect(Array.map(reactions, ({ id }) => id)).toStrictEqual([onShip.id]);
      expect(ops).toStrictEqual([{ evidence: [{ kind: "decision", id: "purge-run-decision" }] }]);
      expect(revisions).toStrictEqual([{ summary: "" }]);
      expect(phaseChanges).toStrictEqual([
        { why: null, evidence: [{ kind: "decision", id: "purge-run-decision" }] },
        {
          why: "Waiting on the audit.",
          evidence: [{ kind: "decision", id: "purge-run-decision" }],
        },
      ]);
      expect(brief.sentences).toStrictEqual([
        {
          section: "direction",
          text: "Audit first.",
          storyIds: [],
          sources: [{ kind: "decision", id: "d1" }],
          gates: [],
          accessGates: [],
        },
        {
          section: "direction",
          text: "The decision stands.",
          storyIds: [STORY_ID],
          sources: [
            { kind: "story", id: STORY_ID },
            { kind: "decision", id: "d2" },
          ],
          gates: [],
          accessGates: [],
        },
        {
          section: "direction",
          text: "Hiring is on track.",
          storyIds: [UNTOUCHED_STORY_ID],
          sources: [{ kind: "story", id: UNTOUCHED_STORY_ID }],
          gates: [],
          accessGates: [],
        },
      ]);
      expect(Array.map(writes, ({ payload }) => [payload.storyId, payload.urgency])).toStrictEqual([
        [STORY_ID, "urgent"],
      ]);
    }).pipe(Effect.provide(PurgeTestLayer)),
  );

  it.effect(
    "expands a deleted agent chat into its answers and events",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const answer = yield* db.memberAgentConversationAssistantMessage.create({
          data: {
            conversationId: PRIVATE_CHAT_ID,
            message: { id: "purge-run-answer", role: "assistant", parts: [] },
          },
        });

        yield* db.memberAgentConversationEvent.create({
          data: {
            id: "purge-run-event",
            conversationId: PRIVATE_CHAT_ID,
            sortPath: "0001",
            assistantMessageId: answer.id,
          },
        });
        yield* seedStory({
          storyId: STORY_ID,
          citations: [["run1", "agentMessage", "purge-run-event"]],
        });
        yield* memory.seed({
          storyId: STORY_ID,
          doc: storyDocJson("Launch", agentRun(["purge-run-event"]), paragraph("p1", text("Kept"))),
        });

        yield* runEvidencePurge({
          organizationId: REINTERSECT_ORG_ID,
          refs: [{ kind: "agentChat", id: PRIVATE_CHAT_ID }],
        }).pipe(Effect.provide(memory.layer));

        const requests = yield* memory.requests;
        const core = yield* memory.core(STORY_ID);

        expect(requests[1]).toMatchObject({
          _tag: "write",
          request: {
            ops: [
              {
                _tag: "purgeEvidence",
                refs: [
                  { kind: "agentChat", id: PRIVATE_CHAT_ID },
                  { kind: "agentMessage", id: "purge-run-event" },
                ],
              },
            ],
          },
        });
        expect(
          Option.map(core, (doc) => Array.map(doc.children, (child) => child.type.name)),
        ).toStrictEqual(Option.some([STORY_NODE.title, "paragraph"]));
      }).pipe(Effect.provide(PurgeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect("still clears the rows when the collab owner no longer has the story", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const memory = yield* makeStoryCollabClientMemory;

      yield* seedStory({ storyId: STORY_ID, citations: [["p1", "chatMessage", REPLY_ID]] });

      yield* runEvidencePurge({ organizationId: REINTERSECT_ORG_ID, refs: PAYLOAD_REFS }).pipe(
        Effect.provide(memory.layer),
      );

      const story = yield* db.story.findUniqueOrThrow({
        where: { id: STORY_ID },
        select: { whereStands: true },
      });

      expect(story.whereStands).toBeNull();
    }).pipe(Effect.provide(PurgeTestLayer)),
  );
});
