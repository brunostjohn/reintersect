import type { CircleScope, PlacementFollowUps } from "#circleChat/types";
import { newConversationRef } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { PROVISIONAL_BELOW } from "#circleChat/constants";
import { captureConversationsStartedBy } from "#circleChat/conversationStarted";
import { applyPlacements } from "#circleChat/place/apply";
import { NO_FOLLOW_UPS, placementFollowUps } from "#circleChat/place/followUps";
import { writePlacementLogRows } from "#circleChat/place/log";
import { mentionRow } from "#circleChat/place/logRows";

const MENTION_CONVERSATION = newConversationRef("mention");

const NEW_MENTION_RULE = "mention:new";

interface MentionCandidate {
  readonly candidate: string;
  readonly candidateSource: "inlineReply" | "placed";
}

interface LikelyConversationOptions {
  readonly teamId: string;
  readonly messageId: string;
  readonly inlineParentPostId: string | null;
}

const likelyConversation = Effect.fn("circleChat.mention.likelyConversation")(function* ({
  teamId,
  messageId,
  inlineParentPostId,
}: LikelyConversationOptions) {
  const db = yield* PrismaService;

  const placed = yield* db.messagePlacementLog.findFirst({
    where: {
      messageId,
      role: "primary",
      source: "structurer",
      chosen: { not: null },
      confidence: { gte: PROVISIONAL_BELOW },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { chosen: true },
  });
  const candidates = Array.getSomes([
    Option.map(
      Option.fromNullable(inlineParentPostId),
      (candidate): MentionCandidate => ({ candidate, candidateSource: "inlineReply" }),
    ),
    Option.map(
      Option.flatMap(Option.fromNullable(placed), ({ chosen }) => Option.fromNullable(chosen)),
      (candidate): MentionCandidate => ({ candidate, candidateSource: "placed" }),
    ),
  ]);
  const live = yield* db.conversationCard.findMany({
    where: {
      id: { in: Array.map(candidates, ({ candidate }) => candidate) },
      teamId,
      post: { mergedIntoPostId: null },
    },
    select: { id: true },
  });

  return {
    candidates,
    chosen: Array.findFirst(candidates, ({ candidate }) =>
      Array.some(live, ({ id }) => id === candidate),
    ),
  };
});

export interface FiledMention {
  readonly postId: string;
  readonly followUps: PlacementFollowUps;
}

export interface FileAgentMentionOptions {
  readonly circle: CircleScope;
  readonly messageId: string;
  readonly triggeredByMemberId: string;
  readonly requestKey: string;
}

export const fileAgentMention = Effect.fn("circleChat.mention.file")(function* ({
  circle,
  messageId,
  triggeredByMemberId,
  requestKey,
}: FileAgentMentionOptions) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findFirst({
    where: { id: messageId, teamId: circle.teamId },
    select: { postId: true, filing: true, replyToMessage: { select: { postId: true } } },
  });

  if (message === null) return Option.none<FiledMention>();
  if (message.postId !== null) {
    return Option.some<FiledMention>({ postId: message.postId, followUps: NO_FOLLOW_UPS });
  }

  const member = yield* db.member.findFirst({
    where: { id: triggeredByMemberId, organizationId: circle.organizationId },
    select: { userId: true },
  });

  if (member === null) return Option.none<FiledMention>();

  const ctx = {
    memberId: triggeredByMemberId,
    userId: member.userId,
    orgId: circle.organizationId,
  };
  const likely = yield* likelyConversation({
    teamId: circle.teamId,
    messageId,
    inlineParentPostId: message.replyToMessage?.postId ?? null,
  });
  const conversation = Option.match(likely.chosen, {
    onNone: () => MENTION_CONVERSATION,
    onSome: ({ candidate }) => candidate,
  });

  yield* writePlacementLogRows([
    mentionRow({
      teamId: circle.teamId,
      requestKey,
      target: { messageId, filing: message.filing },
      chosen: conversation,
      rule: Option.match(likely.chosen, {
        onNone: () => NEW_MENTION_RULE,
        onSome: ({ candidateSource }) => `mention:${candidateSource}`,
      }),
      candidates: JSON.stringify(likely.candidates),
    }),
  ]);

  const applied = yield* applyPlacements({
    teamId: circle.teamId,
    requestKey,
    moves: [{ messageId, conversation }],
    titleHints: new Map(),
    ctx,
  });

  yield* captureConversationsStartedBy({
    circle,
    ctx,
    postIds: applied.createdPostIds,
    pass: "agent_mention",
    messageCount: 1,
  });

  return pipe(
    Array.findFirst(applied.messages, (placed) => placed.messageId === messageId),
    Option.flatMap(({ toPostId }) => Option.fromNullable(toPostId)),
    Option.map(
      (postId): FiledMention => ({
        postId,
        followUps: placementFollowUps({
          pass: "place",
          applied: applied.messages,
          unsettledIds: [],
          remaining: false,
        }),
      }),
    ),
  );
});
