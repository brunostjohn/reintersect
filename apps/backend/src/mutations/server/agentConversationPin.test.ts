import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { agentConversationPinServerMutators } from "#mutations/server/agentConversationPin";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const capturedEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents);

const seedChat = (memberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const id = createId();

    yield* db.memberAgentConversation.create({
      data: { id, memberId, organizationId: REINTERSECT_ORG_ID, title: "Pinned chat" },
    });

    return id;
  });

describe("[zero.server] agentConversationPin", () => {
  it.effect(
    "captures pin, move and unpin once each",
    Effect.fn(
      function* () {
        const conversationId = yield* seedChat(BRUNO_MEMBER_ID);
        const pin = runMutator(agentConversationPinServerMutators.pin, {
          args: { id: createId(), conversationId, position: "a0" },
          ctx: bruno,
        });
        const unpin = runMutator(agentConversationPinServerMutators.unpin, {
          args: { conversationId },
          ctx: bruno,
        });

        yield* pin;
        yield* pin;
        yield* runMutator(agentConversationPinServerMutators.move, {
          args: {
            conversationId,
            position: "a1",
            beforeConversationId: null,
            afterConversationId: null,
            method: "menu",
          },
          ctx: bruno,
        });
        yield* unpin;
        yield* unpin;

        const captures = yield* capturedEvents;

        expect(Array.map(captures, ({ event }) => event)).toStrictEqual([
          "agent_conversation_pinned",
          "agent_conversation_pin_moved",
          "agent_conversation_unpinned",
        ]);
        expect(captures[0]?.properties).toMatchObject({
          conversation_id: conversationId,
          pin_count: 1,
        });
        expect(captures[1]?.properties).toMatchObject({ method: "menu" });
        expect(captures[2]?.properties).toMatchObject({ pin_count: 0 });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures nothing when the pin is refused",
    Effect.fn(
      function* () {
        const conversationId = yield* seedChat(FABIA_MEMBER_ID);

        const result = yield* runMutator(agentConversationPinServerMutators.pin, {
          args: { id: createId(), conversationId, position: "a0" },
          ctx: bruno,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(yield* capturedEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
