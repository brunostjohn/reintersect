import type { CircleScope, PlacementFollowUps } from "#circleChat/types";
import { newConversationRef } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Context, Duration, Effect, Option, pipe, Schedule, Schema } from "effect";
import { structuringSettings } from "#circleChat/config";
import { PROVISIONAL_BELOW } from "#circleChat/constants";
import { captureConversationsStartedBy } from "#circleChat/conversationStarted";
import { applyPlacements } from "#circleChat/place/apply";
import { NO_FOLLOW_UPS, placementFollowUps } from "#circleChat/place/followUps";
import { writePlacementLogRows } from "#circleChat/place/log";
import { mentionRow } from "#circleChat/place/logRows";

const MENTION_CONVERSATION = newConversationRef("mention");

const NEW_MENTION_RULE = "mention:new";

const MENTION_PLACEMENT_POLL = Duration.millis(250);

export class MentionPlacementWait extends Context.Reference<MentionPlacementWait>()(
  "@reintersect/background-jobs/circleChat/MentionPlacementWait",
  { defaultValue: () => Duration.seconds(15) },
) {}

export class AgentMentionPlacementChangedError extends Schema.TaggedError<AgentMentionPlacementChangedError>()(
  "AgentMentionPlacementChangedError",
  { teamId: Schema.String, messageId: Schema.String },
) {}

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

interface MentionReadOptions {
  readonly teamId: string;
  readonly messageId: string;
}

const readMention = Effect.fn("circleChat.mention.read")(function* ({
  teamId,
  messageId,
}: MentionReadOptions) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.findFirst({
    where: { id: messageId, teamId },
    select: { postId: true, filing: true, replyToMessage: { select: { postId: true } } },
  });
});

type MentionMessage = Effect.Effect.Success<ReturnType<typeof readMention>>;

const awaitingPlacement = (message: MentionMessage) =>
  message !== null &&
  message.postId === null &&
  message.filing === "pending" &&
  (message.replyToMessage?.postId ?? null) === null;

const untilPlaced = (wait: Duration.Duration) =>
  Schedule.identity<MentionMessage>().pipe(
    Schedule.zipLeft(Schedule.spaced(MENTION_PLACEMENT_POLL)),
    Schedule.zipLeft(
      Schedule.recurs(
        Math.floor(Duration.toMillis(wait) / Duration.toMillis(MENTION_PLACEMENT_POLL)),
      ),
    ),
  );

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
  const settings = yield* structuringSettings;
  const wait = settings.visibility === "shadow" ? Duration.zero : yield* MentionPlacementWait;

  const message = yield* readMention({ teamId: circle.teamId, messageId }).pipe(
    Effect.repeat({ schedule: untilPlaced(wait), while: awaitingPlacement }),
  );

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

  yield* db.messagePlacementLog.updateMany({
    where: {
      requestKey,
      messageId,
      pass: "mention",
      role: "primary",
      source: "structurer",
      outcome: "stale",
    },
    data: { outcome: "logged" },
  });

  const applied = yield* applyPlacements({
    teamId: circle.teamId,
    requestKey,
    moves: [
      { messageId, conversation, expected: { postId: message.postId, filing: message.filing } },
    ],
    titleHints: new Map(),
    ctx,
  });
  const placed = Array.findFirst(applied.messages, (entry) => entry.messageId === messageId);

  if (
    Option.exists(
      placed,
      ({ outcome, toPostId, filing }) =>
        outcome === "stale" &&
        toPostId === null &&
        filing !== message.filing &&
        (filing === "pending" || filing === "machine"),
    )
  ) {
    return yield* new AgentMentionPlacementChangedError({ teamId: circle.teamId, messageId });
  }

  yield* captureConversationsStartedBy({
    circle,
    ctx,
    postIds: applied.createdPostIds,
    pass: "agent_mention",
    messageCount: 1,
  });

  return pipe(
    placed,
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
