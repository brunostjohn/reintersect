import type { TaskOutcome } from "#ai/taskOutcome";
import { PrismaService, READABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import {
  agentConversationViewingRedisKey,
  REALTIME_ACTIVITY_VIEWING_TTL,
} from "@reintersect/effect/schema";
import { readToolkitMetadata } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, Schema } from "effect";
import { connectionPurposeSentence } from "#ai/clientTools/createConnection.client";
import { readLivePresenceInstances } from "#lib/notifications/redis";
import { NotificationKeys } from "#notifications/utils";

export const AGENT_ATTENTION_BODY_LENGTH_LIMIT = 220;

export const AGENT_ATTENTION_TAGS = ["agents"];

const PendingAttentionTool = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("tool-createConnection"),
    input: Schema.Struct({ toolkitSlug: Schema.String, purpose: Schema.String }),
  }),
  Schema.Struct({
    type: Schema.Literal("tool-multiChoice"),
    input: Schema.Struct({
      questions: Schema.Array(
        Schema.Struct({ title: Schema.String, subtitle: Schema.optional(Schema.String) }),
      ),
    }),
  }),
);

type PendingAttentionTool = typeof PendingAttentionTool.Type;

export interface PendingAttention {
  readonly memberId: string;
  readonly organizationId: string;
  readonly title: string | null;
  readonly part: PendingAttentionTool;
}

export const describePendingTool = Effect.fn("agentAttention.describePendingTool")(
  (part: PendingAttentionTool, possessive: string) =>
    Match.value(part).pipe(
      Match.when({ type: "tool-createConnection" }, ({ input: { purpose, toolkitSlug } }) =>
        readToolkitMetadata(toolkitSlug).pipe(
          Effect.map(({ name }) => name),
          Effect.catchAll((cause) =>
            Effect.logWarning("Failed to read the toolkit name for an agent notification", {
              cause,
              toolkitSlug,
            }).pipe(Effect.as(toolkitSlug)),
          ),
          Effect.map((toolkitName) => ({
            reason: "authorization" as const,
            subject: `${possessive} agent needs access to ${toolkitName}.`,
            body: connectionPurposeSentence({ toolkitName, purpose }),
          })),
        ),
      ),
      Match.when({ type: "tool-multiChoice" }, ({ input: { questions } }) =>
        Effect.succeed({
          reason: "question" as const,
          subject: `${possessive} agent has a question for you.`,
          body: Option.match(Array.head(questions), {
            onNone: () => "Open the conversation to answer.",
            onSome: ({ subtitle, title }) => (subtitle ? `${title} ${subtitle}` : title),
          }),
        }),
      ),
      Match.exhaustive,
    ),
);

export const loadPendingAttention = Effect.fn("agentAttention.loadPendingAttention")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation
    .findFirst({
      where: { id: conversationId, deletedAt: null, ongoingStreamId: null },
      select: { memberId: true, organizationId: true, title: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(conversation)) return Option.none<PendingAttention>();

  const latestAssistantEvent = yield* db.memberAgentConversationEvent
    .findFirst({
      where: { conversationId, parentId: null, assistantMessageId: { not: null } },
      orderBy: { sortPath: "desc" },
      select: { assistantMessage: { select: { transcriptSummary: true, triggeredById: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.gen(function* () {
    const { assistantMessage } = yield* latestAssistantEvent;
    const { transcriptSummary, triggeredById } = yield* Option.fromNullable(assistantMessage);
    const summary = yield* Option.fromNullable(transcriptSummary);
    const pending = yield* Array.head(summary.pendingClientTools);
    const part = yield* Schema.decodeUnknownOption(PendingAttentionTool)(pending);

    return {
      memberId: triggeredById ?? conversation.value.memberId,
      organizationId: conversation.value.organizationId,
      title: conversation.value.title,
      part,
    };
  });
});

export interface TaskOutcomeAttention {
  readonly memberId: string;
  readonly organizationId: string;
  readonly title: string | null;
  readonly outcome: TaskOutcome;
}

export const loadTaskOutcome = Effect.fn("agentAttention.loadTaskOutcome")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation
    .findFirst({
      where: { id: conversationId, deletedAt: null, ongoingStreamId: null },
      select: { memberId: true, organizationId: true, title: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(conversation)) return Option.none<TaskOutcomeAttention>();

  const latestAssistantEvent = yield* db.memberAgentConversationEvent
    .findFirst({
      where: { conversationId, parentId: null, assistantMessageId: { not: null } },
      orderBy: { sortPath: "desc" },
      select: { assistantMessage: { select: { transcriptSummary: true, triggeredById: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.gen(function* () {
    const { assistantMessage } = yield* latestAssistantEvent;
    const { transcriptSummary, triggeredById } = yield* Option.fromNullable(assistantMessage);
    const { kind, sentence } = yield* Option.fromNullable(transcriptSummary?.outcome);

    return {
      memberId: triggeredById ?? conversation.value.memberId,
      organizationId: conversation.value.organizationId,
      title: conversation.value.title,
      outcome: { kind, sentence },
    };
  });
});

export const loadParticipantCandidates = Effect.fn("agentAttention.loadParticipantCandidates")(
  function* (conversationId: string, turnStarterId: string) {
    const db = yield* PrismaService;

    const conversation = yield* db.memberAgentConversation
      .findFirst({
        where: { id: conversationId, deletedAt: null },
        select: {
          memberId: true,
          participants: {
            where: { member: { deactivated: false } },
            select: { memberId: true },
          },
          sharedWithMembers: {
            where: { permission: { in: READABLE_SHARE_PERMISSIONS } },
            select: { memberId: true },
          },
          sharedWithCircles: {
            where: { permission: { in: READABLE_SHARE_PERMISSIONS } },
            select: {
              team: {
                select: {
                  teamMembers: {
                    where: { disabled: false, member: { deactivated: false } },
                    select: { memberId: true },
                  },
                },
              },
            },
          },
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(conversation)) return [];

    const accessibleMemberIds = new Set([
      conversation.value.memberId,
      ...Array.map(conversation.value.sharedWithMembers, (share) => share.memberId),
      ...Array.flatMap(conversation.value.sharedWithCircles, (share) =>
        Array.map(share.team.teamMembers, (teamMember) => teamMember.memberId),
      ),
    ]);

    return Array.filterMap(conversation.value.participants, ({ memberId }) =>
      memberId !== turnStarterId && accessibleMemberIds.has(memberId)
        ? Option.some(memberId)
        : Option.none(),
    );
  },
);

export const readViewingMemberIds = Effect.fn("agentAttention.readViewingMemberIds")(function* (
  conversationId: string,
) {
  const instances = yield* readLivePresenceInstances(
    agentConversationViewingRedisKey(conversationId),
    REALTIME_ACTIVITY_VIEWING_TTL,
  ).pipe(
    Effect.catchAll((cause) =>
      Effect.logWarning("Failed to check agent conversation viewing presence", {
        cause,
        conversationId,
      }).pipe(Effect.as([] as string[])),
    ),
  );

  return new Set(
    Array.filterMap(instances, (instance) => Option.fromNullable(instance.split(":", 1)[0])),
  );
});

export const readMutedMemberIds = Effect.fn("agentAttention.readMutedMemberIds")(function* (
  conversationId: string,
  memberIds: ReadonlyArray<string>,
) {
  if (memberIds.length === 0) return new Set<string>();

  const db = yield* PrismaService;

  const mutes = yield* db.memberAgentConversationMute.findMany({
    where: { conversationId, memberId: { in: [...memberIds] } },
    select: { memberId: true },
  });

  return new Set(Array.map(mutes, ({ memberId }) => memberId));
});

interface FilterAlreadyNotifiedOptions {
  readonly conversationId: string;
  readonly notificationType: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const filterAlreadyNotified = Effect.fn("agentAttention.filterAlreadyNotified")(function* ({
  conversationId,
  notificationType,
  memberIds,
}: FilterAlreadyNotifiedOptions) {
  if (memberIds.length === 0) return [...memberIds];

  const db = yield* PrismaService;

  const existing = yield* db.notification.findMany({
    where: {
      memberId: { in: [...memberIds] },
      notificationType,
      isRead: false,
      isArchived: false,
      deleteKeys: { has: NotificationKeys.agentConversation(conversationId) },
    },
    select: { memberId: true },
  });
  const notified = new Set(Array.map(existing, ({ memberId }) => memberId));

  return Array.filter(memberIds, (memberId) => !notified.has(memberId));
});
