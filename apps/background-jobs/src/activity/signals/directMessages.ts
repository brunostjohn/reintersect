import type { ActivitySignal } from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import { PrismaService } from "@reintersect/database";
import { dmStreamKey } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import { recipientIsViewing } from "#lib/notifications/dmViewing";
import { activeNotificationMuteWhere } from "#lib/notifications/notificationMute";

interface DmPair {
  readonly memberId: string;
  readonly partnerId: string;
}

const keyOf = ({ id, createdAt }: { readonly id: string; readonly createdAt: Date }) =>
  dmStreamKey(createdAt.getTime(), id);

export const dmSnapshot = Effect.fn("activity.signals.dmSnapshot")(function* ({
  memberId,
  partnerId,
}: DmPair) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const conversation = yield* db.memberChatConversation.findUnique({
    where: { fromMemberId_toMemberId: { fromMemberId: partnerId, toMemberId: memberId } },
    select: { lastReadMessage: { select: { id: true, createdAt: true } } },
  });
  const muted = yield* db.memberChatConversation.findFirst({
    where: {
      fromMemberId: partnerId,
      toMemberId: memberId,
      ...activeNotificationMuteWhere(new Date(now)),
    },
    select: { id: true },
  });
  const replied = yield* db.memberChatMessage.findFirst({
    where: { fromMemberId: memberId, toMemberId: partnerId, kind: "message" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, createdAt: true },
  });

  return {
    readThroughKey: Option.getOrNull(
      Option.map(Option.fromNullable(conversation?.lastReadMessage), keyOf),
    ),
    repliedThroughKey: Option.getOrNull(Option.map(Option.fromNullable(replied), keyOf)),
    readAt: conversation?.lastReadMessage?.createdAt.getTime() ?? null,
    repliedAt: replied?.createdAt.getTime() ?? null,
    muted: muted !== null,
  };
});

interface DirectSignalOptions {
  readonly kind: "new-direct-message" | "dm-agent-replied";
  readonly messageId: string;
  readonly recipientOf: (message: {
    readonly fromMemberId: string;
    readonly toMemberId: string;
  }) => DmPair;
  readonly memberIds: ReadonlyArray<string>;
}

const directSignals = Effect.fn("activity.signals.direct")(function* ({
  kind,
  messageId,
  recipientOf,
  memberIds,
}: DirectSignalOptions) {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage.findUnique({
    where: { id: messageId },
    select: {
      id: true,
      createdAt: true,
      fromMemberId: true,
      toMemberId: true,
      fromMember: { select: { organizationId: true } },
    },
  });

  if (message === null) return [];

  const pair = recipientOf(message);

  if (!Array.contains(memberIds, pair.memberId)) return [];

  const snapshot = yield* dmSnapshot(pair);
  const viewing = yield* recipientIsViewing(pair.partnerId, pair.memberId);
  const key = keyOf(message);
  const agentAnswer = kind === "dm-agent-replied";

  return [
    {
      kind,
      organizationId: message.fromMember.organizationId,
      context: {
        circleId: null,
        cardId: null,
        title: null,
        titleByMachine: false,
        agentKind: null,
      },
      subject: { kind: "dm", id: pair.partnerId },
      position: { streamKind: "dm", streamId: pair.partnerId, key },
      occurrenceKey: key,
      actorId: agentAnswer ? null : message.fromMemberId,
      occurredAt: message.createdAt.getTime(),
      watchingMemberIds: viewing ? [pair.memberId] : [],
      audience: [
        {
          memberId: pair.memberId,
          reason: agentAnswer ? "agentAnswered" : "direct",
          tier: snapshot.muted && !agentAnswer ? "worthKnowing" : "needsYou",
          verb: "reply",
          target: messageId,
          readThroughKey: snapshot.readThroughKey,
          repliedThroughKey: snapshot.repliedThroughKey,
          request:
            snapshot.muted && !agentAnswer
              ? null
              : { identity: `dm:${messageId}`, mode: "conversational" as const },
        },
      ],
    } satisfies ActivitySignal,
  ];
});

export const newDirectMessageSignals = ({
  payload: { messageId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly messageId: string }>) =>
  directSignals({
    kind: "new-direct-message",
    messageId,
    memberIds,
    recipientOf: ({ fromMemberId, toMemberId }) => ({
      memberId: toMemberId,
      partnerId: fromMemberId,
    }),
  });

export const dmAgentRepliedSignals = ({
  payload: { messageId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly messageId: string }>) =>
  directSignals({
    kind: "dm-agent-replied",
    messageId,
    memberIds,
    recipientOf: ({ fromMemberId, toMemberId }) => ({
      memberId: fromMemberId,
      partnerId: toMemberId,
    }),
  });
