import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { circleChatClientMutators, postClientMutators } from "#mutations/index";

const sendRemembered = Effect.fn("test.sendRemembered")(function* () {
  const db = yield* PrismaService;
  const id = createId();
  const memoryId = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("I'm in Lisbon all next week"),
    },
    ctx: BRUNO_CTX,
  });
  yield* db.agentMemory.create({
    data: {
      id: memoryId,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "knowledge",
      text: "Bruno is in Lisbon all next week",
      contentHash: memoryId,
    },
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId,
      sourceKind: "reply",
      sourceKey: `reply:${id}`,
      replyId: id,
      postId: null,
      observedAt: new Date(createdAt),
    },
  });

  return id;
});

const provenanceOf = Effect.fn("test.provenanceOf")(function* (replyId: string) {
  const db = yield* PrismaService;

  return yield* db.agentMemoryProvenance.findMany({
    where: { replyId },
    select: { postId: true },
  });
});

describe("[zero.server] memory provenance follows its message", () => {
  it.effect(
    "points a remembered message's provenance at the conversation it moves into, and back to the chat",
    Effect.fn(
      function* () {
        const messageId = yield* sendRemembered();
        const postId = createId();

        yield* runMutator(circleChatClientMutators.startConversation, {
          args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
          ctx: BRUNO_CTX,
        });

        expect(yield* provenanceOf(messageId)).toStrictEqual([{ postId }]);

        yield* runMutator(circleChatClientMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [messageId],
            toPostId: null,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* provenanceOf(messageId)).toStrictEqual([{ postId: null }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the provenance of a deleted conversation's messages",
    Effect.fn(
      function* () {
        const messageId = yield* sendRemembered();
        const postId = createId();

        yield* runMutator(circleChatClientMutators.startConversation, {
          args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });

        expect(yield* provenanceOf(messageId)).toStrictEqual([{ postId: null }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
