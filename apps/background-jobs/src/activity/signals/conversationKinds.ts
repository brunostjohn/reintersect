import type {
  ActivityReason,
  ActivitySignal,
  ConversationAskSignalSchema,
  ConversationNoticeSignalSchema,
} from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import type { ConversationAudience } from "./conversation";
import type { Placement } from "./placement";
import { PrismaService } from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { Array, Clock, Effect, Option } from "effect";
import {
  contextOfFacts,
  conversationActorId,
  isParticipant,
  loadConversationAudience,
  snapshotOf,
} from "./conversation";
import { placementFor } from "./placement";

export const postActivitySignals = Effect.fn("activity.signals.postActivity")(function* ({
  payload: { eventId, postId, replyId },
  memberIds,
}: ActivitySignalBuilderInput<{
  readonly eventId: string;
  readonly postId: string;
  readonly replyId: string;
}>) {
  const db = yield* PrismaService;

  const audience = yield* loadConversationAudience({ postId, memberIds });
  const reply = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: replyId },
    select: { author: { select: { memberId: true } } },
  });

  return Option.toArray(
    Option.map(
      audience,
      ({ organizationId, facts, snapshots, watchingMemberIds }): ActivitySignal => ({
        kind: "new-post-activity",
        organizationId,
        context: contextOfFacts(facts),
        subject: { kind: "conversation", id: postId },
        position: { streamKind: "conversation", streamId: postId, key: eventId },
        occurrenceKey: eventId,
        actorId: reply?.author.memberId ?? null,
        occurredAt: decodeUlidTime(eventId),
        watchingMemberIds,
        audience: Array.filterMap(memberIds, (memberId) => {
          const snapshot = snapshotOf(snapshots, memberId);
          const reason = isParticipant(facts, memberId)
            ? Option.some<ActivityReason>("inConversation")
            : Option.filter(Option.some<ActivityReason>("followingCircle"), () =>
                Option.contains(facts.circleKind, "posts"),
              );

          return Option.map(reason, (found) => ({
            ...placementFor(memberId, {
              reason: found,
              tier: "worthKnowing",
              verb: null,
              target: found === "inConversation" ? replyId : null,
            }),
            readThroughKey: snapshot.readThroughKey,
            repliedThroughKey: snapshot.repliedThroughKey,
          }));
        }),
      }),
    ),
  );
});

type NoticeKind = (typeof ConversationNoticeSignalSchema.Type)["kind"];

type AskKind = (typeof ConversationAskSignalSchema.Type)["kind"];

interface DiscreteSignalOptions {
  readonly postId: string;
  readonly memberIds: ReadonlyArray<string>;
  readonly occurrenceKey: string;
  readonly actorId: string | null;
  readonly occurredAt: number;
  readonly placement: Placement;
}

const discreteAudience = (
  { snapshots }: ConversationAudience,
  memberIds: ReadonlyArray<string>,
  placement: Placement,
) =>
  Array.map(memberIds, (memberId) => ({
    ...placementFor(memberId, placement),
    readAt: snapshotOf(snapshots, memberId).readAt,
  }));

export const conversationNoticeSignals = Effect.fn("activity.signals.conversationNotice")(
  function* (kind: NoticeKind, options: DiscreteSignalOptions) {
    const audience = yield* loadConversationAudience(options);

    return Option.toArray(
      Option.map(
        audience,
        (loaded): ActivitySignal => ({
          kind,
          organizationId: loaded.organizationId,
          context: contextOfFacts(loaded.facts),
          subject: { kind: "conversation", id: options.postId },
          occurrenceKey: options.occurrenceKey,
          actorId: options.actorId,
          occurredAt: options.occurredAt,
          watchingMemberIds: loaded.watchingMemberIds,
          audience: discreteAudience(loaded, options.memberIds, options.placement),
        }),
      ),
    );
  },
);

interface AskSignalOptions extends DiscreteSignalOptions {
  readonly requestIdentity: string;
}

export const conversationAskSignals = Effect.fn("activity.signals.conversationAsk")(function* (
  kind: AskKind,
  options: AskSignalOptions,
) {
  const audience = yield* loadConversationAudience(options);

  return Option.toArray(
    Option.map(
      audience,
      (loaded): ActivitySignal => ({
        kind,
        organizationId: loaded.organizationId,
        context: contextOfFacts(loaded.facts),
        subject: { kind: "conversation", id: options.postId },
        occurrenceKey: options.occurrenceKey,
        actorId: options.actorId,
        occurredAt: options.occurredAt,
        watchingMemberIds: loaded.watchingMemberIds,
        audience: Array.map(options.memberIds, (memberId) => {
          const snapshot = snapshotOf(loaded.snapshots, memberId);

          return {
            ...placementFor(memberId, options.placement),
            readAt: snapshot.readAt,
            repliedAt: snapshot.repliedAt,
            request: { identity: options.requestIdentity, mode: "conversational" as const },
          };
        }),
      }),
    ),
  );
});

export const postMentionSignals = Effect.fn("activity.signals.postMention")(function* ({
  payload: { postId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly postId: string }>) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: { createdAt: true, author: { select: { memberId: true, kind: true } } },
  });

  if (post === null) return [];

  return yield* conversationAskSignals("person-mentioned-in-post", {
    postId,
    memberIds,
    occurrenceKey: `mention:post:${postId}`,
    requestIdentity: `mention:post:${postId}`,
    actorId: yield* conversationActorId({ postId, author: post.author }),
    occurredAt: post.createdAt.getTime(),
    placement: { reason: "mentioned", tier: "needsYou", verb: "reply", target: null },
  });
});

export const waitingOnYouSignals = Effect.fn("activity.signals.waitingOnYou")(function* ({
  payload: { postId, memberId, changeId, whyMessageId },
  memberIds,
}: ActivitySignalBuilderInput<{
  readonly postId: string;
  readonly memberId: string;
  readonly changeId: string;
  readonly whyMessageId: string | null;
}>) {
  const db = yield* PrismaService;

  const change = yield* db.conversationStatusChange.findUnique({
    where: { id: changeId },
    select: { createdAt: true },
  });

  if (change === null) return [];

  const why = yield* Effect.transposeMapOption(Option.fromNullable(whyMessageId), (id) =>
    db.teamMessageBoardPostComment.findUnique({
      where: { id },
      select: { author: { select: { memberId: true } } },
    }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

  return yield* conversationAskSignals("conversation-waiting-on-you", {
    postId,
    memberIds: Array.filter(memberIds, (id) => id === memberId),
    occurrenceKey: `status:${changeId}:${memberId}`,
    requestIdentity: `status:${changeId}:${memberId}`,
    actorId: Option.getOrNull(Option.flatMapNullable(why, ({ author }) => author.memberId)),
    occurredAt: change.createdAt.getTime(),
    placement: { reason: "waitingOnYou", tier: "needsYou", verb: "answer", target: whyMessageId },
  });
});

export const agreedSignals = Effect.fn("activity.signals.agreed")(function* ({
  payload: { postId, changeId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly postId: string; readonly changeId: string }>) {
  const db = yield* PrismaService;

  const change = yield* db.conversationStatusChange.findUnique({
    where: { id: changeId },
    select: { createdAt: true, source: true, actorMemberId: true },
  });
  const card = yield* db.conversationCard.findUnique({
    where: { id: postId },
    select: { agreedMessageId: true },
  });

  if (change === null) return [];

  const audience = yield* loadConversationAudience({ postId, memberIds });

  return Option.toArray(
    Option.map(
      audience,
      (loaded): ActivitySignal => ({
        kind: "conversation-agreed",
        organizationId: loaded.organizationId,
        context: contextOfFacts(loaded.facts),
        subject: { kind: "conversation", id: postId },
        occurrenceKey: `status:${changeId}:agreed`,
        actorId: change.source === "person" ? change.actorMemberId : null,
        occurredAt: change.createdAt.getTime(),
        watchingMemberIds: loaded.watchingMemberIds,
        audience: Array.map(memberIds, (memberId) => {
          const snapshot = snapshotOf(loaded.snapshots, memberId);

          return {
            ...placementFor(memberId, {
              reason: "agreed",
              tier: "needsYou",
              verb: "makeDecision",
              target: card?.agreedMessageId ?? null,
            }),
            readAt: snapshot.readAt,
            repliedAt: snapshot.repliedAt,
            request: { identity: `status:${changeId}`, mode: "exact" as const },
          };
        }),
      }),
    ),
  );
});

export const newCirclePostSignals = Effect.fn("activity.signals.newCirclePost")(function* ({
  payload: { postId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly postId: string }>) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: { createdAt: true, author: { select: { memberId: true, kind: true } } },
  });

  if (post === null) return [];

  return yield* conversationNoticeSignals("new-circle-post", {
    postId,
    memberIds,
    occurrenceKey: `post:${postId}`,
    actorId: yield* conversationActorId({ postId, author: post.author }),
    occurredAt: post.createdAt.getTime(),
    placement: { reason: "followingCircle", tier: "worthKnowing", verb: null, target: null },
  });
});

export const pollClosedSignals = Effect.fn("activity.signals.pollClosed")(function* ({
  payload: { pollId, closureVersion },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly pollId: string; readonly closureVersion: number }>) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const poll = yield* db.poll.findFirst({
    where: { id: pollId },
    select: { postId: true, commentId: true, closedAt: true, closedByMemberId: true },
  });

  if (poll === null) return [];

  return yield* conversationNoticeSignals("poll-closed", {
    postId: poll.postId,
    memberIds,
    occurrenceKey: `poll:${pollId}:${closureVersion}`,
    actorId: poll.closedByMemberId,
    occurredAt: poll.closedAt?.getTime() ?? now,
    placement: {
      reason: "inConversation",
      tier: "worthKnowing",
      verb: null,
      target: poll.commentId,
    },
  });
});

export const postDecidedSignals = Effect.fn("activity.signals.postDecided")(function* ({
  payload: { postId, decisionId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly postId: string; readonly decisionId: string }>) {
  const db = yield* PrismaService;

  const decision = yield* db.teamMessageBoardPostDecision.findUnique({
    where: { id: decisionId },
    select: { createdAt: true, resolvedById: true },
  });

  if (decision === null) return [];

  return yield* conversationNoticeSignals("post-decided", {
    postId,
    memberIds,
    occurrenceKey: `decision:${decisionId}`,
    actorId: decision.resolvedById,
    occurredAt: decision.createdAt.getTime(),
    placement: { reason: "decided", tier: "worthKnowing", verb: "readDecision", target: null },
  });
});

export const movedFromDmSignals = Effect.fn("activity.signals.movedFromDm")(function* ({
  payload: { moveRequestId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly moveRequestId: string }>) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const move = yield* db.dmMoveRequest.findFirst({
    where: { id: moveRequestId },
    select: { postId: true, decidedAt: true, requesterMemberId: true },
  });
  const postId = move?.postId ?? null;

  if (move === null || postId === null) return [];

  const first = yield* db.teamMessageBoardPostComment.findFirst({
    where: { postId },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  return yield* conversationNoticeSignals("conversation-moved-from-dm", {
    postId,
    memberIds,
    occurrenceKey: `move:${moveRequestId}:moved`,
    actorId: move.requesterMemberId,
    occurredAt: move.decidedAt?.getTime() ?? now,
    placement: {
      reason: "movedFromDm",
      tier: "worthKnowing",
      verb: null,
      target: first?.id ?? null,
    },
  });
});
