import type { PendingClientToolPart } from "#ai/pendingClientTool";
import type { AgentUIMessage } from "#exports/ai/index";
import { PrismaService } from "@reintersect/database";
import {
  agentConversationViewingRedisKey,
  REALTIME_ACTIVITY_VIEWING_TTL,
} from "@reintersect/effect/schema";
import { readToolkitMetadata } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { connectionPurposeSentence } from "#ai/clientTools/createConnection.client";
import { pendingClientTools } from "#ai/pendingClientTool";
import { createNotification } from "#lib/notifications/index";
import { readLivePresenceInstances } from "#lib/notifications/redis";
import { NotificationKeys } from "#notifications/utils";

const BODY_LENGTH_LIMIT = 220;

const TAGS = ["agents"];

interface PendingAttention {
  readonly memberId: string;
  readonly title: string | null;
  readonly part: PendingClientToolPart;
}

const describePendingTool = Effect.fn("AgentNeedsAttentionNotification.describePendingTool")(
  function* (part: PendingClientToolPart) {
    switch (part.type) {
      case "tool-createConnection": {
        const { purpose, toolkitSlug } = part.input;

        const toolkitName = yield* readToolkitMetadata(toolkitSlug).pipe(
          Effect.map(({ name }) => name),
          Effect.catchAll((cause) =>
            Effect.logWarning("Failed to read the toolkit name for an agent notification", {
              cause,
              toolkitSlug,
            }).pipe(Effect.as(toolkitSlug)),
          ),
        );

        return {
          reason: "authorization" as const,
          subject: `Your agent needs access to ${toolkitName}.`,
          body: connectionPurposeSentence({ toolkitName, purpose }),
        };
      }
      case "tool-multiChoice": {
        const question = Array.head(part.input.questions);

        return {
          reason: "question" as const,
          subject: "Your agent has a question for you.",
          body: Option.match(question, {
            onNone: () => "Open the conversation to answer.",
            onSome: ({ subtitle, title }) => (subtitle ? `${title} ${subtitle}` : title),
          }),
        };
      }
    }
  },
);

const loadPendingAttention = Effect.fn("AgentNeedsAttentionNotification.loadPendingAttention")(
  function* (conversationId: string) {
    const db = yield* PrismaService;

    const conversation = yield* db.memberAgentConversation
      .findFirst({
        where: { id: conversationId, deletedAt: null, ongoingStreamId: null },
        select: { memberId: true, title: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(conversation)) return Option.none<PendingAttention>();

    const latestAssistantEvent = yield* db.memberAgentConversationEvent
      .findFirst({
        where: { conversationId, assistantMessageId: { not: null } },
        orderBy: { sortPath: "desc" },
        select: { assistantMessage: { select: { message: true } } },
      })
      .pipe(Effect.map(Option.fromNullable));

    return Option.map(
      Option.flatMap(latestAssistantEvent, ({ assistantMessage }) =>
        Option.flatMap(Option.fromNullable(assistantMessage), ({ message }) =>
          Array.head(pendingClientTools(message as AgentUIMessage)),
        ),
      ),
      (part) => ({ memberId: conversation.value.memberId, title: conversation.value.title, part }),
    );
  },
);

const isOwnerViewing = Effect.fn("AgentNeedsAttentionNotification.isOwnerViewing")(function* (
  conversationId: string,
  memberId: string,
) {
  const instances = yield* readLivePresenceInstances(
    agentConversationViewingRedisKey(conversationId),
    REALTIME_ACTIVITY_VIEWING_TTL,
  );

  return instances.some((instance) => instance.split(":", 1)[0] === memberId);
});

export const AgentNeedsAttentionNotification = createNotification({
  id: "agent-needs-attention",
  payload: Schema.Struct({
    conversationId: Schema.String,
  }),
  membersToNotify: Effect.fn("AgentNeedsAttentionNotification.membersToNotify")(function* ({
    conversationId,
  }) {
    const pending = yield* loadPendingAttention(conversationId);
    if (Option.isNone(pending)) return [];

    const viewing = yield* isOwnerViewing(conversationId, pending.value.memberId).pipe(
      Effect.catchAll((cause) =>
        Effect.logWarning("Failed to check agent conversation viewing presence", {
          cause,
          conversationId,
        }).pipe(Effect.as(false)),
      ),
    );

    return viewing ? [] : [pending.value.memberId];
  }),
  create: Effect.fn("AgentNeedsAttentionNotification.create")(function* ({ conversationId }) {
    const pending = yield* loadPendingAttention(conversationId);

    if (Option.isNone(pending)) return undefined;

    const { reason, subject, body } = yield* describePendingTool(pending.value.part);

    return {
      tags: TAGS,
      deleteKeys: [NotificationKeys.agentConversation(conversationId)],
      readKeys: [NotificationKeys.agentConversation(conversationId)],
      subject,
      body: body.replace(/\s+/g, " ").trim().slice(0, BODY_LENGTH_LIMIT),
      data: {
        conversationId,
        conversationTitle: pending.value.title,
        reason,
        workflow: "agent-needs-attention",
        tags: TAGS,
      },
      redirectUrl: `${appUrl}/agents/${conversationId}`,
    };
  }),
});
