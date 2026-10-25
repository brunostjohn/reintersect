import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Array, Effect, Exit } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  grantMemberShare,
  runMutator,
  seedConversation,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { AGENT_CONVERSATION_PIN_LIMIT, agentConversationPinClientMutators } from "#mutations/index";

const pinsOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversationPin.findMany({ where: { memberId }, orderBy: { position: "asc" } }),
  );

const chats = (count: number) =>
  Effect.forEach(Array.makeBy(count, at), (lastMessageAt) =>
    seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt }),
  );

const pin = (conversationId: string, position: string) =>
  runMutator(agentConversationPinClientMutators.pin, {
    args: { id: createId(), conversationId, position },
    ctx: brunoContext,
  });

const pinAll = (conversationIds: ReadonlyArray<string>) =>
  Effect.forEach(conversationIds, (conversationId, index) => pin(conversationId, `a${index}`), {
    discard: true,
  });

const refused = Exit.fail(new NotAllowedException({ message: "You can't pin that conversation." }));

describe("[zero.client] agentConversationPin.pin", () => {
  it.effect(
    "appends pins in order and treats a repeat pin as done",
    Effect.fn(
      function* () {
        const [first, second] = yield* chats(2);

        yield* pin(first ?? "", "a0");
        yield* pin(second ?? "", "a0");
        yield* pin(first ?? "", "zz");

        const pins = yield* pinsOf(BRUNO_MEMBER_ID);

        expect(Array.map(pins, ({ conversationId }) => conversationId)).toEqual([first, second]);
        expect(pins[0]?.position).toBe("a0");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses an eighth pin",
    Effect.fn(
      function* () {
        const conversationIds = yield* chats(AGENT_CONVERSATION_PIN_LIMIT + 1);

        yield* pinAll(conversationIds.slice(0, AGENT_CONVERSATION_PIN_LIMIT));

        const result = yield* pin(conversationIds[AGENT_CONVERSATION_PIN_LIMIT] ?? "", "b0").pipe(
          Effect.exit,
        );

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Unpin a conversation to pin another one." }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "frees a slot when a pinned chat is archived",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationIds = yield* chats(AGENT_CONVERSATION_PIN_LIMIT + 1);

        yield* pinAll(conversationIds.slice(0, AGENT_CONVERSATION_PIN_LIMIT));
        yield* db.memberAgentConversation.update({
          where: { id: conversationIds[0] ?? "" },
          data: { archivedAt: at(60) },
        });

        const result = yield* pin(conversationIds[AGENT_CONVERSATION_PIN_LIMIT] ?? "", "b0").pipe(
          Effect.exit,
        );

        expect(Exit.isSuccess(result)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "pins a chat shared with you and refuses archived, subagent and unshared chats",
    Effect.fn(
      function* () {
        const shared = yield* seedConversation({ memberId: FABIA_MEMBER_ID, lastMessageAt: at(1) });
        const unshared = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(2),
        });
        const archived = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(3),
          archivedAt: at(4),
        });
        const [parent] = yield* chats(1);
        const subagent = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(5),
          parentId: parent,
        });

        yield* grantMemberShare({ conversationId: shared, memberId: BRUNO_MEMBER_ID });

        expect(Exit.isSuccess(yield* pin(shared, "a0").pipe(Effect.exit))).toBe(true);
        expect(yield* pin(unshared, "a1").pipe(Effect.exit)).toStrictEqual(refused);
        expect(yield* pin(archived, "a1").pipe(Effect.exit)).toStrictEqual(refused);
        expect(yield* pin(subagent, "a1").pipe(Effect.exit)).toStrictEqual(refused);
        expect(
          Array.map(yield* pinsOf(BRUNO_MEMBER_ID), ({ conversationId }) => conversationId),
        ).toEqual([shared]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] agentConversationPin.unpin and move", () => {
  it.effect(
    "moves a pin between its neighbours and removes it on unpin",
    Effect.fn(
      function* () {
        const [first, second, third] = yield* chats(3);

        yield* pinAll([first ?? "", second ?? "", third ?? ""]);
        yield* runMutator(agentConversationPinClientMutators.move, {
          args: {
            conversationId: third ?? "",
            position: "a0V",
            beforeConversationId: first ?? null,
            afterConversationId: second ?? null,
            method: "drag",
          },
          ctx: brunoContext,
        });

        const moved = yield* pinsOf(BRUNO_MEMBER_ID);

        expect(Array.map(moved, ({ conversationId }) => conversationId)).toEqual([
          first,
          third,
          second,
        ]);

        yield* runMutator(agentConversationPinClientMutators.unpin, {
          args: { conversationId: third ?? "" },
          ctx: brunoContext,
        });

        const remaining = yield* pinsOf(BRUNO_MEMBER_ID);

        expect(Array.map(remaining, ({ conversationId }) => conversationId)).toEqual([
          first,
          second,
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves someone else's pins alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const [conversationId] = yield* chats(1);

        yield* grantMemberShare({
          conversationId: conversationId ?? "",
          memberId: FABIA_MEMBER_ID,
        });
        yield* db.memberAgentConversationPin.create({
          data: {
            id: createId(),
            memberId: FABIA_MEMBER_ID,
            conversationId: conversationId ?? "",
            position: "a0",
          },
        });
        yield* runMutator(agentConversationPinClientMutators.unpin, {
          args: { conversationId: conversationId ?? "" },
          ctx: brunoContext,
        });

        expect(yield* pinsOf(FABIA_MEMBER_ID)).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
