import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { AgentConversationSharedNotification } from "#notifications/agentConversationShared";

const CONVERSATION_ID = "conversation-1";
const GRANTEE_ID = "member-grantee";
const ACTOR_ID = "member-owner";

const payload = { conversationId: CONVERSATION_ID, memberId: GRANTEE_ID };

describe("agent-conversation-shared recipients", () => {
  it.effect(
    "re-verifies the grant, the grantee, and the conversation when the job executes",
    () => {
      const findUnique = vi.fn(() => Effect.succeed({ memberId: GRANTEE_ID }));
      const layer = Layer.succeed(PrismaService, {
        sharedMemberToMemberAgentConversation: { findUnique },
        memberAgentConversationMute: { findMany: () => Effect.succeed([]) },
      } as never);

      return Effect.gen(function* () {
        if (AgentConversationSharedNotification.isDigested) {
          return yield* Effect.dieMessage("agent-conversation-shared must remain undigested");
        }

        expect(
          yield* AgentConversationSharedNotification.membersToNotify(payload, {
            actorId: ACTOR_ID,
          }),
        ).toEqual([GRANTEE_ID]);

        expect(findUnique).toHaveBeenCalledExactlyOnceWith({
          where: {
            memberId_conversationId: { memberId: GRANTEE_ID, conversationId: CONVERSATION_ID },
            member: { deactivated: false },
            conversation: { deletedAt: null },
          },
          select: { memberId: true },
        });
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("stays quiet once the grant is gone", () => {
    const layer = Layer.succeed(PrismaService, {
      sharedMemberToMemberAgentConversation: { findUnique: () => Effect.succeed(null) },
    } as never);

    return Effect.gen(function* () {
      if (AgentConversationSharedNotification.isDigested) {
        return yield* Effect.dieMessage("agent-conversation-shared must remain undigested");
      }

      expect(
        yield* AgentConversationSharedNotification.membersToNotify(payload, {
          actorId: ACTOR_ID,
        }),
      ).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("never notifies the actor about their own share", () => {
    const layer = Layer.succeed(PrismaService, {} as never);

    return Effect.gen(function* () {
      if (AgentConversationSharedNotification.isDigested) {
        return yield* Effect.dieMessage("agent-conversation-shared must remain undigested");
      }

      expect(
        yield* AgentConversationSharedNotification.membersToNotify(
          { conversationId: CONVERSATION_ID, memberId: GRANTEE_ID },
          { actorId: GRANTEE_ID },
        ),
      ).toEqual([]);
    }).pipe(Effect.provide(layer));
  });
});
