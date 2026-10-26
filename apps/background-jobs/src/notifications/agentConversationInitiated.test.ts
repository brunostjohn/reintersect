import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Schema } from "effect";
import { vi } from "vitest";
import { NotificationRelevanceScheduling } from "#notifications/relevance";

const flags = vi.hoisted(() => ({ extras: true }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    logMemoryExtrasOff: () => EffectRuntime.void,
    memoryExtrasEnabled: () => EffectRuntime.succeed(flags.extras),
    memoryExtrasOn: () => EffectRuntime.succeed(flags.extras),
  };
});

const {
  AgentConversationInitiatedNotification,
  agentConversationInitiatedContent,
  agentConversationInitiatedCreationMembers,
  agentConversationInitiatedRecipients,
  agentConversationInitiatedRelevance,
} = await import("#notifications/agentConversationInitiated");

const CONVERSATION_ID = "conversation-1";

const OWNER_ID = "member-owner";

const POST_ID = "post-1";

const payload = {
  conversationId: CONVERSATION_ID,
  body: "a commitment you recorded is due today",
  reason: "clarification",
} as const;

const titleDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface ConversationRow {
  readonly memberId?: string;
  readonly title?: string | null;
  readonly initiatedFromPost?: { readonly title: unknown } | null;
  readonly initiatedFromPostId?: string | null;
}

const prismaLayer = (
  conversation: ConversationRow | null,
  overrides: Record<string, unknown> = {},
) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: { findFirst: () => Effect.succeed(conversation) },
    memberAgentConversationMute: { findMany: () => Effect.succeed([]) },
    notification: { findMany: () => Effect.succeed([]) },
    teamMessageBoardPost: { findUnique: () => Effect.succeed({ team: { orgId: "org-1" } }) },
    ...overrides,
  } as never);

describe("agent-conversation-initiated recipients", () => {
  it.effect("notifies the member who owns the conversation", () =>
    Effect.gen(function* () {
      expect(yield* agentConversationInitiatedRecipients(payload)).toEqual([OWNER_ID]);
    }).pipe(Effect.provide(prismaLayer({ memberId: OWNER_ID }))),
  );

  it.effect("stays quiet once the conversation is gone", () =>
    Effect.gen(function* () {
      expect(yield* agentConversationInitiatedRecipients(payload)).toEqual([]);
    }).pipe(Effect.provide(prismaLayer(null))),
  );

  it.effect("stays quiet for a muted conversation", () =>
    Effect.gen(function* () {
      expect(yield* agentConversationInitiatedRecipients(payload)).toEqual([]);
    }).pipe(
      Effect.provide(
        prismaLayer(
          { memberId: OWNER_ID },
          {
            memberAgentConversationMute: {
              findMany: () => Effect.succeed([{ memberId: OWNER_ID }]),
            },
          },
        ),
      ),
    ),
  );

  it.effect("creates one notification per conversation but still reaches Activity", () =>
    Effect.gen(function* () {
      expect(yield* agentConversationInitiatedRecipients(payload)).toEqual([OWNER_ID]);
      expect(yield* agentConversationInitiatedCreationMembers([OWNER_ID], payload)).toEqual([]);
    }).pipe(
      Effect.provide(
        prismaLayer(
          { memberId: OWNER_ID },
          { notification: { findMany: () => Effect.succeed([{ memberId: OWNER_ID }]) } },
        ),
      ),
    ),
  );
});

describe("agent-conversation-initiated content", () => {
  it.effect("says the agent started a conversation when no post is behind it", () =>
    Effect.gen(function* () {
      const notification = yield* agentConversationInitiatedContent(payload);

      expect(notification).toMatchObject({
        subject: "Your agent started a conversation",
        body: "a commitment you recorded is due today",
        redirectUrl: expect.stringContaining(`/agents/${CONVERSATION_ID}`),
        tags: ["agents"],
        data: { conversationId: CONVERSATION_ID, workflow: "agent-conversation-initiated" },
      });
      expect(notification?.deleteKeys).toEqual([`agentConversation::${CONVERSATION_ID}`]);
      expect(notification?.readKeys).toEqual([`agentConversation::${CONVERSATION_ID}`]);
    }).pipe(
      Effect.provide(
        prismaLayer({
          title: "From your agent: a commitment is due today",
          initiatedFromPost: null,
        }),
      ),
    ),
  );

  it.effect("names the post when the conversation came from one", () =>
    Effect.gen(function* () {
      const notification = yield* agentConversationInitiatedContent({
        conversationId: CONVERSATION_ID,
        body: "Who hands billing over?",
        reason: "clarification",
      });

      expect(notification).toMatchObject({
        subject: "Your agent has a question about Billing handover",
        body: "Who hands billing over?",
      });
    }).pipe(
      Effect.provide(
        prismaLayer({
          title: "From your agent: who is handing this role over?",
          initiatedFromPost: { title: titleDocument("Billing handover") },
        }),
      ),
    ),
  );

  it.effect("falls back to the conversation title when the opener line is empty", () =>
    Effect.gen(function* () {
      const notification = yield* agentConversationInitiatedContent({
        conversationId: CONVERSATION_ID,
        body: "   ",
        reason: "clarification",
      });

      expect(notification).toMatchObject({ body: "From your agent: two work facts disagree" });
    }).pipe(
      Effect.provide(
        prismaLayer({ title: "From your agent: two work facts disagree", initiatedFromPost: null }),
      ),
    ),
  );

  it("treats a payload without a reason as a clarification", () => {
    expect(
      Schema.decodeUnknownSync(AgentConversationInitiatedNotification.payload)({
        conversationId: CONVERSATION_ID,
        body: "Who hands billing over?",
      }),
    ).toEqual({
      conversationId: CONVERSATION_ID,
      body: "Who hands billing over?",
      reason: "clarification",
    });
  });

  it.effect("says Reintersect moved the thread and names the chat", () =>
    Effect.gen(function* () {
      const notification = yield* agentConversationInitiatedContent({
        conversationId: CONVERSATION_ID,
        body: "The rollout plan in three steps",
        reason: "circleThread",
      });

      expect(notification).toMatchObject({
        subject: "Reintersect moved your thread into a chat",
        body: "Rollout plan for the billing handover",
        redirectUrl: expect.stringContaining(`/agents/${CONVERSATION_ID}`),
        tags: ["agents"],
        data: { conversationId: CONVERSATION_ID, workflow: "agent-conversation-initiated" },
      });
      expect(notification?.readKeys).toEqual([`agentConversation::${CONVERSATION_ID}`]);
    }).pipe(
      Effect.provide(
        prismaLayer({
          title: "Rollout plan for the billing handover",
          initiatedFromPost: { title: titleDocument("Billing handover") },
        }),
      ),
    ),
  );

  it.effect("falls back to the payload body for a moved thread whose chat has no title", () =>
    Effect.gen(function* () {
      const notification = yield* agentConversationInitiatedContent({
        conversationId: CONVERSATION_ID,
        body: "The rollout plan in three steps",
        reason: "circleThread",
      });

      expect(notification).toMatchObject({
        subject: "Reintersect moved your thread into a chat",
        body: "The rollout plan in three steps",
      });
    }).pipe(
      Effect.provide(
        prismaLayer({ title: null, initiatedFromPost: { title: titleDocument("Billing") } }),
      ),
    ),
  );

  it.effect("says Reintersect sent what it found for a private reply and previews the answer", () =>
    Effect.gen(function* () {
      const notification = yield* agentConversationInitiatedContent({
        conversationId: CONVERSATION_ID,
        body: "Fabia said the invoice goes out on Friday.",
        reason: "privateReply",
      });

      expect(notification).toMatchObject({
        subject: "Reintersect sent you what it found",
        body: "Fabia said the invoice goes out on Friday.",
        redirectUrl: expect.stringContaining(`/agents/${CONVERSATION_ID}`),
      });
    }).pipe(
      Effect.provide(
        prismaLayer({
          title: "From your agent: what you asked about in a circle",
          initiatedFromPost: { title: titleDocument("Billing handover") },
        }),
      ),
    ),
  );

  it.effect("skips a conversation that was deleted before the job ran", () =>
    Effect.gen(function* () {
      expect(yield* agentConversationInitiatedContent(payload)).toBeUndefined();
    }).pipe(Effect.provide(prismaLayer(null))),
  );
});

describe("agent-conversation-initiated relevance", () => {
  it.effect("scores the post a clarification came from", () => {
    const schedule = vi.fn(() => Effect.void);

    return Effect.gen(function* () {
      yield* agentConversationInitiatedRelevance([{ id: "notification-1" }], payload);

      expect(schedule).toHaveBeenCalledExactlyOnceWith({
        notificationIds: ["notification-1"],
        postId: POST_ID,
        replyIds: [],
      });
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          AnalyticsTestLayer,
          prismaLayer({ initiatedFromPostId: POST_ID }),
          Layer.succeed(NotificationRelevanceScheduling, { schedule }),
        ),
      ),
    );
  });

  it.effect("leaves a morning conversation unscored", () => {
    const schedule = vi.fn(() => Effect.void);

    return Effect.gen(function* () {
      yield* agentConversationInitiatedRelevance([{ id: "notification-1" }], payload);

      expect(schedule).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          AnalyticsTestLayer,
          prismaLayer({ initiatedFromPostId: null }),
          Layer.succeed(NotificationRelevanceScheduling, { schedule }),
        ),
      ),
    );
  });
});
