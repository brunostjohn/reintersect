import type {
  ActivityReason,
  ActivityTier,
  ActivityVerb,
  AgentNoticeSignalSchema,
  AgentRequestSignalSchema,
} from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { legacyRequestMode } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Option } from "effect";
import { loadActivityFacts } from "#lib/notifications/activityFacts";
import { readViewingMemberIds } from "#notifications/agentAttention";
import { contextOfFacts } from "./conversation";

type AgentRequestSignal = typeof AgentRequestSignalSchema.Type;

type AgentNoticeSignal = typeof AgentNoticeSignalSchema.Type;

export interface AgentPlacement {
  readonly reason: ActivityReason;
  readonly tier: ActivityTier;
  readonly verb: ActivityVerb;
  readonly target: string | null;
  readonly request: string | null;
}

interface LoadAgentChatOptions {
  readonly conversationId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const loadAgentChat = Effect.fn("activity.signals.agentChat")(function* ({
  conversationId,
  memberIds,
}: LoadAgentChatOptions) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findFirst({
    where: { id: conversationId, deletedAt: null },
    select: { organizationId: true, memberId: true },
  });

  if (conversation === null) return Option.none();

  const facts = yield* loadActivityFacts("agentChat", { conversationId });
  const reads = yield* db.memberAgentConversationRead.findMany({
    where: { conversationId, memberId: { in: [...memberIds] }, markedUnreadAt: null },
    select: { memberId: true, lastReadAt: true },
  });
  const viewing = yield* readViewingMemberIds(conversationId);

  return Option.some({
    conversationId,
    ownerId: conversation.memberId,
    organizationId: conversation.organizationId,
    context: contextOfFacts(facts),
    viewingMemberIds: Array.filter(memberIds, (memberId) => viewing.has(memberId)),
    readAts: HashMap.fromIterable(
      Array.map(reads, ({ memberId, lastReadAt }) => [memberId, lastReadAt.getTime()] as const),
    ),
  });
});

export type AgentChat = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof loadAgentChat>>
>;

interface AgentOccurrence {
  readonly chat: AgentChat;
  readonly occurrenceKey: string;
  readonly occurredAt: number;
  readonly starterId: string | null;
  readonly memberIds: ReadonlyArray<string>;
}

const actorGroups = ({ starterId, memberIds }: AgentOccurrence) =>
  Array.filter(
    [
      { actorId: null, memberIds: Array.filter(memberIds, (memberId) => memberId === starterId) },
      {
        actorId: starterId,
        memberIds: Array.filter(memberIds, (memberId) => memberId !== starterId),
      },
    ],
    (group) => Array.isNonEmptyReadonlyArray(group.memberIds),
  );

const signalBase = (occurrence: AgentOccurrence, actorId: string | null) => ({
  organizationId: occurrence.chat.organizationId,
  context: occurrence.chat.context,
  subject: { kind: "agentChat" as const, id: occurrence.chat.conversationId },
  occurrenceKey: occurrence.occurrenceKey,
  actorId,
  occurredAt: occurrence.occurredAt,
  watchingMemberIds: occurrence.chat.viewingMemberIds,
});

const readAtOf = (chat: AgentChat, memberId: string) =>
  Option.getOrNull(HashMap.get(chat.readAts, memberId));

interface AgentRequestSignalsOptions extends AgentOccurrence {
  readonly kind: AgentRequestSignal["kind"];
  readonly placementOf: (memberId: string) => AgentPlacement;
}

export const agentRequestSignals = ({
  kind,
  placementOf,
  ...occurrence
}: AgentRequestSignalsOptions) =>
  Array.map(
    actorGroups(occurrence),
    ({ actorId, memberIds }): AgentRequestSignal => ({
      ...signalBase(occurrence, actorId),
      kind,
      audience: Array.map(memberIds, (memberId) => {
        const { request, ...placement } = placementOf(memberId);

        return {
          memberId,
          ...placement,
          readAt: readAtOf(occurrence.chat, memberId),
          repliedAt: null,
          request:
            request === null
              ? null
              : { identity: request, mode: legacyRequestMode(placement.reason) },
        };
      }),
    }),
  );

interface AgentNoticeSignalsOptions extends AgentOccurrence {
  readonly kind: AgentNoticeSignal["kind"];
  readonly placement: Omit<AgentPlacement, "request">;
}

export const agentNoticeSignals = ({ kind, placement, ...occurrence }: AgentNoticeSignalsOptions) =>
  Array.map(
    actorGroups(occurrence),
    ({ actorId, memberIds }): AgentNoticeSignal => ({
      ...signalBase(occurrence, actorId),
      kind,
      audience: Array.map(memberIds, (memberId) => ({
        memberId,
        ...placement,
        readAt: readAtOf(occurrence.chat, memberId),
      })),
    }),
  );
