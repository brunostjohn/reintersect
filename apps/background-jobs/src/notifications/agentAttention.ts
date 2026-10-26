import type { TaskOutcome } from "#ai/taskOutcome";
import { PrismaService, READABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import {
  agentConversationViewingRedisKey,
  REALTIME_ACTIVITY_VIEWING_TTL,
} from "@reintersect/effect/schema";
import { readToolkitMetadata } from "@reintersect/effect/services";
import { Array, Config, Duration, Effect, Match, Option, Schema } from "effect";
import { connectionPurposeSentence } from "#ai/clientTools/createConnection.client";
import { readLivePresenceInstances } from "#lib/notifications/redis";
import { NotificationKeys } from "#notifications/utils";

export const AGENT_ATTENTION_BODY_LENGTH_LIMIT = 220;

export const AGENT_ATTENTION_TAGS = ["agents"];

export const AGENT_ATTENTION_NOTIFICATION_DELAY = Config.duration(
  "AGENT_ATTENTION_NOTIFICATION_DELAY",
).pipe(Config.withDefault(Duration.seconds(30)));

const AppConnectionInput = Schema.Struct({ toolkitSlug: Schema.String, purpose: Schema.String });

const McpConnectionInput = Schema.Struct({
  connectorId: Schema.String,
  scope: Schema.optional(Schema.String),
  purpose: Schema.String,
});

const PendingAttentionTool = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("tool-createConnection"),
    input: Schema.Union(AppConnectionInput, McpConnectionInput),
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

export type AttentionRequest =
  | PendingAttentionTool
  | { readonly type: "approval"; readonly appName: string }
  | { readonly type: "input"; readonly connectorName: string };

export interface PendingAttention {
  readonly memberId: string;
  readonly organizationId: string;
  readonly title: string | null;
  readonly part: AttentionRequest;
}

const MISSING_CONNECTOR_NAME = "an app";

const describeAppConnection = (
  { purpose, toolkitSlug }: typeof AppConnectionInput.Type,
  possessive: string,
) =>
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
  );

const describeMcpConnection = Effect.fn("agentAttention.describeMcpConnection")(function* (
  { connectorId, scope, purpose }: typeof McpConnectionInput.Type,
  possessive: string,
) {
  const db = yield* PrismaService;

  const connectorName = yield* db.mcpConnector
    .findFirst({ where: { id: connectorId }, select: { name: true } })
    .pipe(
      Effect.map((connector) =>
        Option.fromNullable(connector).pipe(
          Option.map(({ name }) => name),
          Option.getOrElse(() => MISSING_CONNECTOR_NAME),
        ),
      ),
    );
  const access = scope === undefined ? "access" : "more access";

  return {
    reason: "authorization" as const,
    subject: `${possessive} agent needs ${access} to ${connectorName}.`,
    body: connectionPurposeSentence({ toolkitName: connectorName, purpose }),
  };
});

export const describePendingTool = Effect.fn("agentAttention.describePendingTool")(
  (part: AttentionRequest, possessive: string) =>
    Match.value(part).pipe(
      Match.when({ type: "tool-createConnection" }, ({ input }) =>
        "connectorId" in input
          ? describeMcpConnection(input, possessive)
          : describeAppConnection(input, possessive),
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
      Match.when({ type: "approval" }, ({ appName }) =>
        Effect.succeed({
          reason: "approval" as const,
          subject: `${possessive} agent needs your approval.`,
          body: `It wants to use ${appName}. Open the conversation to approve or deny it.`,
        }),
      ),
      Match.when({ type: "input" }, ({ connectorName }) =>
        Effect.succeed({
          reason: "input" as const,
          subject: `${possessive} agent needs your input.`,
          body: `${connectorName} is asking for a few details. Open the conversation to answer.`,
        }),
      ),
      Match.exhaustive,
    ),
);

export const loadSettledConversation = Effect.fn("agentAttention.loadSettledConversation")(
  function* (conversationId: string) {
    const db = yield* PrismaService;

    const conversation = yield* db.memberAgentConversation.findFirst({
      where: { id: conversationId, deletedAt: null },
      select: { ...conversationTurnStateSelect, memberId: true, organizationId: true, title: true },
    });

    return Option.fromNullable(conversation).pipe(
      Option.filter((row) => conversationTurnState(row).ongoingStreamId === null),
      Option.map(({ memberId, organizationId, title }) => ({ memberId, organizationId, title })),
    );
  },
);

export const loadPendingAttention = Effect.fn("agentAttention.loadPendingAttention")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const conversation = yield* loadSettledConversation(conversationId);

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

  const conversation = yield* loadSettledConversation(conversationId);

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

export const withoutAgentChatViewers = Effect.fn("agentAttention.withoutViewers")(function* (
  memberIds: ReadonlyArray<string>,
  conversationId: string,
) {
  const viewing = yield* readViewingMemberIds(conversationId);

  return Array.filter(memberIds, (memberId) => !viewing.has(memberId));
});

interface WithoutNotifiedAgentChatViewersOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly conversationId: string;
  readonly notificationType: string;
}

export const withoutNotifiedAgentChatViewers = Effect.fn("agentAttention.withoutNotifiedViewers")(
  function* ({
    memberIds,
    conversationId,
    notificationType,
  }: WithoutNotifiedAgentChatViewersOptions) {
    const visible = yield* withoutAgentChatViewers(memberIds, conversationId);

    return yield* filterAlreadyNotified({ conversationId, notificationType, memberIds: visible });
  },
);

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
