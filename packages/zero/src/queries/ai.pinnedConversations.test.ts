import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { AGENT_CONVERSATION_PIN_LIMIT } from "#mutations/agentConversationPin";
import { aiQueries } from "#queries/ai";

interface SeedPinOptions {
  memberId: string;
  conversationId: string;
  position: string;
}

const seedPin = Effect.fn("test.seedPin")(function* ({
  memberId,
  conversationId,
  position,
}: SeedPinOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationPin.create({
    data: { id: createId(), memberId, conversationId, position },
  });
});

describe("ai.pinnedConversations", () => {
  it.effect(
    "lists the caller's pinned chats in pin order and hides archived or unshared ones",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const later = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(1) });
        const first = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(2) });
        const shared = yield* seedConversation({ memberId: FABIA_MEMBER_ID, lastMessageAt: at(3) });
        const archived = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(4),
          archivedAt: at(5),
        });
        const revoked = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(6),
        });
        const fabiaOnly = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(7),
        });

        yield* grantMemberShare({ conversationId: shared, memberId: BRUNO_MEMBER_ID });
        yield* grantMemberShare({ conversationId: revoked, memberId: BRUNO_MEMBER_ID });
        yield* Effect.forEach(
          [
            { memberId: BRUNO_MEMBER_ID, conversationId: later, position: "a3" },
            { memberId: BRUNO_MEMBER_ID, conversationId: first, position: "a0" },
            { memberId: BRUNO_MEMBER_ID, conversationId: shared, position: "a1" },
            { memberId: BRUNO_MEMBER_ID, conversationId: archived, position: "a2" },
            { memberId: BRUNO_MEMBER_ID, conversationId: revoked, position: "a4" },
            { memberId: FABIA_MEMBER_ID, conversationId: fabiaOnly, position: "a0" },
          ],
          seedPin,
          { discard: true },
        );
        yield* db.sharedMemberToMemberAgentConversation.deleteMany({
          where: { conversationId: revoked },
        });

        const pins = yield* runZQL(
          aiQueries.pinnedConversations.fn({ args: {}, ctx: brunoContext }),
        );

        expect(pins.map(({ conversationId }) => conversationId)).toStrictEqual([
          first,
          shared,
          later,
        ]);
        expect(pins.map(({ conversation }) => conversation?.id)).toStrictEqual([
          first,
          shared,
          later,
        ]);
        expect(pins[1]?.conversation?.state?.id).toBe(shared);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows no more than the pin limit when an unarchived chat comes back over it",
    () =>
      Effect.gen(function* () {
        const conversationIds = yield* Effect.forEach(
          Array.makeBy(AGENT_CONVERSATION_PIN_LIMIT + 1, at),
          (lastMessageAt) => seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt }),
        );

        yield* Effect.forEach(
          conversationIds,
          (conversationId, index) =>
            seedPin({ memberId: BRUNO_MEMBER_ID, conversationId, position: `a${index}` }),
          { discard: true },
        );

        const pins = yield* runZQL(
          aiQueries.pinnedConversations.fn({ args: {}, ctx: brunoContext }),
        );

        expect(pins.map(({ conversationId }) => conversationId)).toStrictEqual(
          conversationIds.slice(0, AGENT_CONVERSATION_PIN_LIMIT),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
