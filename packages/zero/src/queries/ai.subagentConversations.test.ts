import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { builder } from "#builder";
import {
  accessibleAgentConversationById,
  accessibleAgentTranscriptById,
  ownedAgentConversationById,
  reactableAgentConversationById,
  writableAgentConversationById,
} from "#helpers/index";
import { aiQueries } from "#queries/ai";

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const seedSubagent = Effect.fn("test.seedSubagent")(function* () {
  const db = yield* PrismaService;

  const parentId = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(0) });
  const childId = yield* seedConversation({
    memberId: BRUNO_MEMBER_ID,
    lastMessageAt: at(1),
    parentId,
  });
  const messageId = createId();
  const eventId = createUlid(at(1).getTime());

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: messageId,
      conversationId: childId,
      message: { id: messageId, role: "assistant", parts: [] },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: {
      id: eventId,
      conversationId: childId,
      sortPath: eventId,
      assistantMessageId: messageId,
    },
  });

  return { parentId, childId, eventId };
});

const eventIdsOf = (conversationId: string, ctx: typeof brunoContext) =>
  runZQL(
    aiQueries.conversationEvents.fn({
      args: { conversationId, dir: "forward", limit: 10, start: null },
      ctx,
    }),
  ).pipe(Effect.map((events) => events.map(({ id }) => id)));

describe("subagent conversations", () => {
  it.effect(
    "lets whoever can read the parent chat read its subagent, and nobody else",
    () =>
      Effect.gen(function* () {
        const { parentId, childId, eventId } = yield* seedSubagent();

        yield* grantMemberShare({ conversationId: parentId, memberId: FABIA_MEMBER_ID });

        expect(yield* eventIdsOf(childId, brunoContext)).toStrictEqual([eventId]);
        expect(yield* eventIdsOf(childId, fabiaContext)).toStrictEqual([eventId]);
        expect(yield* eventIdsOf(childId, austinContext)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "ignores shares on the subagent itself and hides it once the parent is deleted",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { parentId, childId } = yield* seedSubagent();

        yield* grantMemberShare({ conversationId: childId, memberId: FABIA_MEMBER_ID });

        expect(yield* eventIdsOf(childId, fabiaContext)).toStrictEqual([]);

        yield* db.memberAgentConversation.update({
          where: { id: parentId },
          data: { deletedAt: at(2) },
        });

        expect(yield* eventIdsOf(childId, brunoContext)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "reads a subagent only as a transcript, never as a conversation to act on",
    () =>
      Effect.gen(function* () {
        const { childId } = yield* seedSubagent();
        const conversation = builder.memberAgentConversation;

        const transcript = yield* runZQL(
          accessibleAgentTranscriptById(brunoContext, childId)(conversation).one(),
        );
        const accessible = yield* runZQL(
          accessibleAgentConversationById(brunoContext, childId)(conversation).one(),
        );
        const writable = yield* runZQL(
          writableAgentConversationById(brunoContext, childId)(conversation).one(),
        );
        const reactable = yield* runZQL(
          reactableAgentConversationById(brunoContext, childId)(conversation).one(),
        );
        const owned = yield* runZQL(
          ownedAgentConversationById(brunoContext, childId)(conversation).one(),
        );

        expect(transcript?.id).toBe(childId);
        expect(accessible).toBeUndefined();
        expect(writable).toBeUndefined();
        expect(reactable).toBeUndefined();
        expect(owned).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
