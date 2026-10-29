import type { StoryMarkJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  circleStoryGate,
  conversationSourceKey,
  STORY_UNGATED_KEY,
  type StoryGate,
} from "@reintersect/effect/schema";
import { paragraph, privateSection, storyDocJson, text } from "@reintersect/story-doc/testing";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, DateTime, Effect, Option } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { buildPassContext } from "#stories/write/context";
import {
  blockLine,
  SHARED_DM_MEMBER,
  SHARED_DM_PAIR,
  seedSharedDmStory,
} from "#stories/write/sharedDmTestFixtures";
import { STORY_ALREADY_TOLD, StoryPass } from "#stories/write/types";

const STORY_ID = "context-story";

const PRIVATE = circleStoryGate(PRIVATE_CIRCLE_ID);

const AT = new Date("2026-10-20T09:00:00.000Z");

const PRIVATE_ACTIVITY = new Date("2026-10-22T09:00:00.000Z");

interface ConversationSeed {
  readonly teamId: string;
  readonly title: string;
  readonly waitingOnMemberId: string;
}

const seedConversation = Effect.fn("test.context.seedConversation")(function* ({
  teamId,
  title,
  waitingOnMemberId,
}: ConversationSeed) {
  const db = yield* PrismaService;

  const postId = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument(title),
      content: textDocument(`${title}: where it stands.`),
      createdAt: AT,
    },
  });
  yield* db.conversationCard.create({
    data: { id: postId, teamId, titleText: title, phase: "doing" },
  });
  yield* db.conversationMember.create({
    data: { teamId, postId, memberId: waitingOnMemberId, waitingOn: true },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: `${postId}-reply`,
      postId,
      authorId: FABIA_MEMBER_ID,
      content: textDocument(`More on ${title}.`),
      createdAt: AT,
    },
  });

  return postId;
});

const postCite = (postId: string, gate: StoryGate | null): StoryMarkJson => ({
  type: "provenance",
  attrs: {
    sources: [{ kind: "post", ref: postId, quote: null, ...(gate === null ? {} : { gate }) }],
  },
});

const seedWorld = Effect.gen(function* () {
  const db = yield* PrismaService;
  const memory = yield* makeStoryCollabClientMemory;

  yield* seedAccessWorld;

  const publicPost = yield* seedConversation({
    teamId: PUBLIC_CIRCLE_ID,
    title: "Launch plan",
    waitingOnMemberId: BRUNO_MEMBER_ID,
  });
  const privatePost = yield* seedConversation({
    teamId: PRIVATE_CIRCLE_ID,
    title: "Pricing secret",
    waitingOnMemberId: FABIA_MEMBER_ID,
  });

  yield* seedStory(STORY_ID, { startedAt: AT, lastActivityAt: AT });
  yield* db.storySource.createMany({
    data: [
      {
        storyId: STORY_ID,
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation",
        sourceKey: conversationSourceKey(publicPost),
        postId: publicPost,
        gateKey: STORY_UNGATED_KEY,
        assignedBy: "machine",
        assignedRule: "cluster",
        occurredAt: AT,
        lastActivityAt: AT,
      },
      {
        storyId: STORY_ID,
        organizationId: REINTERSECT_ORG_ID,
        kind: "conversation",
        sourceKey: conversationSourceKey(privatePost),
        postId: privatePost,
        gateKind: "circle",
        gateKey: PRIVATE,
        gateTeamId: PRIVATE_CIRCLE_ID,
        assignedBy: "machine",
        assignedRule: "cluster",
        occurredAt: AT,
        lastActivityAt: PRIVATE_ACTIVITY,
      },
    ],
  });
  yield* memory.seed({
    storyId: STORY_ID,
    doc: storyDocJson(
      "Launch",
      paragraph("p1", text("The launch is on Friday.", postCite(publicPost, null))),
      privateSection(
        { blockId: "s1", gate: PRIVATE },
        paragraph("s1p", text("Pricing stays private.", postCite(privatePost, PRIVATE))),
      ),
    ),
  });

  return { memory, publicPost, privatePost };
});

const build = (pass: StoryPass) =>
  buildPassContext({ organizationId: REINTERSECT_ORG_ID, storyId: STORY_ID, pass });

describe("buildPassContext", () => {
  it.effect(
    "never lets a gated source into the audience pass",
    () =>
      Effect.gen(function* () {
        const { memory, privatePost } = yield* seedWorld;

        const built = yield* Effect.provide(build(StoryPass.Audience()), memory.layer);
        const reads = yield* memory.requests;
        const shown = JSON.stringify({
          evidence: Array.fromIterable(built.ctx.evidence.values()),
          blocks: built.ctx.blocks,
          rendered: built.renderedBlocks,
        });

        expect(Array.map(reads, ({ request }) => request)).toEqual([{ gates: [] }]);
        expect(Array.map(built.ctx.blocks, ({ blockId }) => blockId)).toEqual(["title", "p1"]);
        expect(built.ctx.sourceTitles).toEqual(["Launch plan"]);
        expect(Array.fromIterable(built.ctx.waitingOnCandidates)).toEqual([BRUNO_MEMBER_ID]);
        expect(
          Array.every(Array.fromIterable(built.ctx.evidence.values()), ({ gate }) => gate === null),
        ).toBe(true);
        expect(shown).not.toContain(privatePost);
        expect(shown).not.toContain("Pricing");
        expect(built.ctx.covered(PRIVATE)).toBe(false);
        expect(built.audienceLabel).toBe("everyone in the workspace");
        expect(DateTime.toEpochMillis(built.lastActivityAt)).toBe(AT.getTime());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "lets a gate pass see its gate's blocks and gather evidence only from its gate's sources",
    () =>
      Effect.gen(function* () {
        const { memory, publicPost, privatePost } = yield* seedWorld;

        const built = yield* Effect.provide(build(StoryPass.Gate({ gate: PRIVATE })), memory.layer);
        const gathered = Array.filter(Array.fromIterable(built.ctx.evidence.values()), ({ key }) =>
          key.startsWith("e"),
        );
        const reads = yield* memory.requests;
        const section = Array.findFirst(built.ctx.blocks, ({ blockId }) => blockId === "s1");

        expect(Array.map(reads, ({ request }) => request)).toEqual([{ gates: [PRIVATE] }]);
        expect(Array.map(built.ctx.blocks, ({ blockId }) => blockId)).toEqual([
          "title",
          "p1",
          "s1",
        ]);
        expect(Option.map(section, ({ gate }) => gate)).toEqual(Option.some(PRIVATE));
        expect([...built.ctx.sourceTitles].sort()).toEqual(["Launch plan", "Pricing secret"]);
        expect([...built.ctx.waitingOnCandidates].sort()).toEqual(
          [BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort(),
        );
        expect(
          Array.some(
            Array.fromIterable(built.ctx.evidence.values()),
            ({ provenance }) => provenance.ref === privatePost,
          ),
        ).toBe(true);
        expect(Array.isNonEmptyReadonlyArray(gathered)).toBe(true);
        expect(Array.every(gathered, ({ gate }) => gate === PRIVATE)).toBe(true);
        expect(
          Array.some(
            gathered,
            ({ sourceKey, provenance }) =>
              sourceKey === conversationSourceKey(publicPost) || provenance.ref === publicPost,
          ),
        ).toBe(false);
        expect(built.labels.gates.get(PRIVATE)).toBe(PRIVATE_CIRCLE_ID);
        expect(built.renderedBlocks).toContain(`private to ${PRIVATE_CIRCLE_ID}`);
        expect(DateTime.toEpochMillis(built.lastActivityAt)).toBe(PRIVATE_ACTIVITY.getTime());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "lets a member pass read the pair sections it covers, marked already told",
    () =>
      Effect.gen(function* () {
        const memory = yield* seedSharedDmStory(STORY_ID);

        const built = yield* Effect.provide(
          build(StoryPass.Gate({ gate: SHARED_DM_MEMBER })),
          memory.layer,
        );
        const reads = yield* memory.requests;
        const told = (blockId: string) =>
          Option.map(blockLine(built.renderedBlocks, blockId), (line) =>
            line.includes(STORY_ALREADY_TOLD),
          );

        expect(Array.map(reads, ({ request }) => request)).toEqual([
          { gates: [SHARED_DM_MEMBER, SHARED_DM_PAIR] },
        ]);
        expect(Array.map(built.ctx.blocks, ({ blockId }) => blockId)).toEqual([
          "title",
          "p1",
          "s1",
          "s2",
        ]);
        expect(built.ctx.covered(SHARED_DM_PAIR)).toBe(true);
        expect(told("p1")).toEqual(Option.some(true));
        expect(told("s1")).toEqual(Option.some(true));
        expect(told("s2")).toEqual(Option.some(false));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves the pair pass blind to the member's sections",
    () =>
      Effect.gen(function* () {
        const memory = yield* seedSharedDmStory(STORY_ID);

        const built = yield* Effect.provide(
          build(StoryPass.Gate({ gate: SHARED_DM_PAIR })),
          memory.layer,
        );
        const reads = yield* memory.requests;

        expect(Array.map(reads, ({ request }) => request)).toEqual([{ gates: [SHARED_DM_PAIR] }]);
        expect(Array.map(built.ctx.blocks, ({ blockId }) => blockId)).toEqual([
          "title",
          "p1",
          "s1",
        ]);
        expect(built.ctx.covered(SHARED_DM_MEMBER)).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
