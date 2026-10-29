import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  agentChatSourceKey,
  agentChatStoryGate,
  circleStoryGate,
  conversationSourceKey,
} from "@reintersect/effect/schema";
import { paragraph, privateSection, storyDocJson, text } from "@reintersect/story-doc/testing";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { regateWriteId } from "./doc.ts";
import { runRegate } from "./run.ts";
import {
  makeCirclePrivate,
  makeCirclePublic,
  seedRegateStory,
  sourceGateOf,
} from "./testFixtures.ts";

const RegateTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const STORY_ID = "story-regate-run";

const REQUEST_KEY = "regate-request-1";

const CIRCLE_GATE = circleStoryGate(PUBLIC_CIRCLE_ID);

type StoryCollabMemory = Effect.Effect.Success<typeof makeStoryCollabClientMemory>;

const circleScope = (teamId: string) => ({ _tag: "circle" as const, teamId });

const topLevel = (memory: StoryCollabMemory, storyId: string) =>
  Effect.map(memory.core(storyId), (core) =>
    Option.map(core, ({ children }) =>
      Array.map(children, (child) => [child.type.name, child.attrs.gate ?? null] as const),
    ),
  );

const seedPublicConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
  const replyId = `${postId}-reply`;

  yield* db.teamMessageBoardPostComment.create({
    data: { id: replyId, postId, authorId: FABIA_MEMBER_ID, content: textDocument("Ship it.") },
  });

  return { postId, replyId, sourceKey: conversationSourceKey(postId) };
});

const UNGATED_DOC = storyDocJson(
  "Launch",
  paragraph("p1", text("We ship Friday.")),
  paragraph("p2", text("Fabia agreed.")),
  paragraph("p3", text("Nothing cited here.")),
);

describe("runRegate", () => {
  it.effect(
    "narrows a circle that went private and gates every block that cites it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const { postId, replyId, sourceKey } = yield* seedPublicConversation;

        yield* seedRegateStory({
          storyId: STORY_ID,
          whereStandsSources: [{ kind: "reply", id: replyId }],
          sources: [{ kind: "conversation", sourceKey, entityId: postId, gate: null }],
          citations: [
            ["p1", "conversation", postId],
            ["p2", "chatMessage", replyId],
          ],
        });
        yield* memory.seed({ storyId: STORY_ID, doc: UNGATED_DOC });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: circleScope(PUBLIC_CIRCLE_ID),
          requestKey: REQUEST_KEY,
        }).pipe(Effect.provide(memory.layer));

        const requests = yield* memory.requests;
        const blocks = yield* topLevel(memory, STORY_ID);
        const row = yield* sourceGateOf(STORY_ID, sourceKey);
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: STORY_ID },
          select: { whereStands: true, audienceKind: true, audienceTeamId: true },
        });
        const rewrites = yield* scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

        expect(requests).toMatchObject([
          { _tag: "read", storyId: STORY_ID, request: { gates: null } },
          {
            _tag: "write",
            storyId: STORY_ID,
            request: {
              origin: {
                kind: "agent",
                passGate: null,
                writeId: regateWriteId({
                  storyId: STORY_ID,
                  requestKey: REQUEST_KEY,
                  step: "gate",
                  gate: CIRCLE_GATE,
                  blockIds: ["p1", "p2"],
                }),
              },
              ops: [
                { _tag: "gateContent", blockIds: ["p1"], ranges: [], gate: CIRCLE_GATE },
                { _tag: "gateContent", blockIds: ["p2"], ranges: [], gate: CIRCLE_GATE },
              ],
              durability: "persisted",
            },
          },
          { _tag: "read", storyId: STORY_ID, request: { gates: null } },
        ]);
        expect(story).toMatchObject({ audienceKind: "circle", audienceTeamId: PUBLIC_CIRCLE_ID });
        expect(blocks).toStrictEqual(
          Option.some([
            [STORY_NODE.title, null],
            [STORY_NODE.privateSection, CIRCLE_GATE],
            [STORY_NODE.privateSection, CIRCLE_GATE],
            ["paragraph", null],
          ]),
        );
        expect(row).toStrictEqual({
          gateKind: "circle",
          gateKey: CIRCLE_GATE,
          gateTeamId: PUBLIC_CIRCLE_ID,
          gateAgentConversationId: null,
        });
        expect(story.whereStands).toBeNull();
        expect(Array.map(rewrites, ({ payload }) => payload.storyId)).toStrictEqual([STORY_ID]);
      }).pipe(Effect.provide(RegateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "narrows an agent chat that lost its circle share to the chat itself",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const chat = yield* db.memberAgentConversation.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            sharedWithCircles: { create: { teamId: PUBLIC_CIRCLE_ID, permission: "read" } },
          },
        });
        const answer = yield* db.memberAgentConversationAssistantMessage.create({
          data: {
            conversationId: chat.id,
            message: { id: "regate-answer", role: "assistant", parts: [] },
          },
        });
        const sourceKey = agentChatSourceKey(chat.id);
        const chatGate = agentChatStoryGate(chat.id);

        yield* seedRegateStory({
          storyId: STORY_ID,
          sources: [{ kind: "agentChat", sourceKey, entityId: chat.id, gate: null }],
          citations: [["p1", "agentMessage", answer.id]],
        });
        yield* memory.seed({ storyId: STORY_ID, doc: UNGATED_DOC });
        yield* db.sharedCircleToMemberAgentConversation.deleteMany({
          where: { conversationId: chat.id },
        });

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: { _tag: "agentChat", agentConversationId: chat.id },
          requestKey: REQUEST_KEY,
        }).pipe(Effect.provide(memory.layer));

        const requests = yield* memory.requests;
        const row = yield* sourceGateOf(STORY_ID, sourceKey);

        expect(requests[1]).toMatchObject({
          _tag: "write",
          request: {
            ops: [{ _tag: "gateContent", blockIds: ["p1"], ranges: [], gate: chatGate }],
          },
        });
        expect(row).toStrictEqual({
          gateKind: "agentChat",
          gateKey: chatGate,
          gateTeamId: null,
          gateAgentConversationId: chat.id,
        });
      }).pipe(Effect.provide(RegateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never widens a source whose circle went public",
    () =>
      Effect.gen(function* () {
        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const postId = yield* seedConversation(PRIVATE_CIRCLE_ID);
        const sourceKey = conversationSourceKey(postId);
        const privateGate = circleStoryGate(PRIVATE_CIRCLE_ID);

        yield* seedRegateStory({
          storyId: STORY_ID,
          sources: [{ kind: "conversation", sourceKey, entityId: postId, gate: privateGate }],
          citations: [["p1", "conversation", postId]],
        });
        yield* memory.seed({
          storyId: STORY_ID,
          doc: storyDocJson(
            "Launch",
            privateSection({ blockId: "s1", gate: privateGate }, paragraph("p1", text("Quiet."))),
          ),
        });
        yield* makeCirclePublic(PRIVATE_CIRCLE_ID);

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: circleScope(PRIVATE_CIRCLE_ID),
          requestKey: REQUEST_KEY,
        }).pipe(Effect.provide(memory.layer));

        expect(yield* memory.requests).toStrictEqual([]);
        expect(yield* sourceGateOf(STORY_ID, sourceKey)).toMatchObject({
          gateKind: "circle",
          gateKey: privateGate,
        });
      }).pipe(Effect.provide(RegateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "finds nothing left to narrow when it runs again once the story moved into the circle",
    () =>
      Effect.gen(function* () {
        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const { postId, sourceKey } = yield* seedPublicConversation;
        const run = runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: circleScope(PUBLIC_CIRCLE_ID),
          requestKey: REQUEST_KEY,
        }).pipe(Effect.provide(memory.layer));

        yield* seedRegateStory({
          storyId: STORY_ID,
          sources: [{ kind: "conversation", sourceKey, entityId: postId, gate: null }],
          citations: [["p1", "conversation", postId]],
        });
        yield* memory.seed({ storyId: STORY_ID, doc: UNGATED_DOC });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);
        yield* run;

        const afterFirst = yield* memory.requests;
        const blocksAfterFirst = yield* topLevel(memory, STORY_ID);

        yield* run;

        expect(yield* memory.requests).toStrictEqual(afterFirst);
        expect(yield* topLevel(memory, STORY_ID)).toStrictEqual(blocksAfterFirst);
        expect(yield* sourceGateOf(STORY_ID, sourceKey)).toMatchObject({ gateKey: CIRCLE_GATE });
      }).pipe(Effect.provide(RegateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "narrows the row without writing when the doc is already gated",
    () =>
      Effect.gen(function* () {
        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const { postId, sourceKey } = yield* seedPublicConversation;

        yield* seedRegateStory({
          storyId: STORY_ID,
          sources: [{ kind: "conversation", sourceKey, entityId: postId, gate: null }],
          citations: [["p1", "conversation", postId]],
        });
        yield* memory.seed({
          storyId: STORY_ID,
          doc: storyDocJson(
            "Launch",
            privateSection({ blockId: "s1", gate: CIRCLE_GATE }, paragraph("p1", text("Quiet."))),
          ),
        });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: circleScope(PUBLIC_CIRCLE_ID),
          requestKey: REQUEST_KEY,
        }).pipe(Effect.provide(memory.layer));

        expect(Array.map(yield* memory.requests, ({ _tag }) => _tag)).toStrictEqual(["read"]);
        expect(yield* topLevel(memory, STORY_ID)).toStrictEqual(
          Option.some([
            [STORY_NODE.title, null],
            [STORY_NODE.privateSection, CIRCLE_GATE],
          ]),
        );
        expect(yield* sourceGateOf(STORY_ID, sourceKey)).toMatchObject({ gateKey: CIRCLE_GATE });
      }).pipe(Effect.provide(RegateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves the doc of a story whose audience is the circle itself",
    () =>
      Effect.gen(function* () {
        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const { postId, sourceKey } = yield* seedPublicConversation;

        yield* seedRegateStory({
          storyId: STORY_ID,
          audienceTeamId: PUBLIC_CIRCLE_ID,
          sources: [{ kind: "conversation", sourceKey, entityId: postId, gate: null }],
          citations: [["p1", "conversation", postId]],
        });
        yield* memory.seed({ storyId: STORY_ID, doc: UNGATED_DOC });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: circleScope(PUBLIC_CIRCLE_ID),
          requestKey: REQUEST_KEY,
        }).pipe(Effect.provide(memory.layer));

        expect(yield* memory.requests).toStrictEqual([]);
        expect(yield* sourceGateOf(STORY_ID, sourceKey)).toMatchObject({ gateKey: CIRCLE_GATE });
      }).pipe(Effect.provide(RegateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
