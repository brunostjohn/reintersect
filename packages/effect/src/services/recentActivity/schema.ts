import { Duration, Schema } from "effect";
import { CircleViewSchema } from "#schema/realtimeActivity";

export const RECENT_ACTIVITY_CAP = 150;
export const RECENT_ACTIVITY_TTL = Duration.days(30);
export const RECENT_ACTIVITY_FLUSH_SIZE = 200;
export const RECENT_ACTIVITY_FLUSH_WINDOW = Duration.seconds(1);
export const RECENT_ACTIVITY_QUEUE_CAPACITY = 10_000;
export const RECENT_ACTIVITY_WRITE_CONCURRENCY = 4;
export const RECENT_ACTIVITY_SHUTDOWN_GRACE = Duration.seconds(3);

export const recentActivityKey = (memberId: string) =>
  `reintersect::recent-activity::{${memberId}}`;

export const RECENT_ACTIVITY_KINDS = [
  "postCreated",
  "postEdited",
  "postViewed",
  "replyCreated",
  "replyEdited",
  "reactionGiven",
  "dmSent",
  "dmViewed",
  "agentConversationViewed",
  "chatMessageSent",
  "chatMessageEdited",
  "circleViewed",
] as const;

export const PUBLIC_RECENT_ACTIVITY_KINDS = [
  "postCreated",
  "postEdited",
  "postViewed",
  "replyCreated",
  "replyEdited",
  "reactionGiven",
  "dmSent",
  "dmViewed",
  "chatMessageSent",
  "chatMessageEdited",
  "circleViewed",
] as const;

export const RecentActivityKind = Schema.Literal(...RECENT_ACTIVITY_KINDS);
export type RecentActivityKind = typeof RecentActivityKind.Type;

export const PublicRecentActivityKind = Schema.Literal(...PUBLIC_RECENT_ACTIVITY_KINDS);
export type PublicRecentActivityKind = typeof PublicRecentActivityKind.Type;

export const ReactionTarget = Schema.Struct({
  type: Schema.Literal("post", "reply", "dm"),
  id: Schema.String,
});
export type ReactionTarget = typeof ReactionTarget.Type;

const PostCreated = Schema.Struct({ kind: Schema.Literal("postCreated"), postId: Schema.String });
const PostEdited = Schema.Struct({ kind: Schema.Literal("postEdited"), postId: Schema.String });
const PostViewed = Schema.Struct({ kind: Schema.Literal("postViewed"), postId: Schema.String });
const ReplyCreated = Schema.Struct({
  kind: Schema.Literal("replyCreated"),
  replyId: Schema.String,
  postId: Schema.String,
  parentReplyId: Schema.optional(Schema.String),
});
const ReplyEdited = Schema.Struct({ kind: Schema.Literal("replyEdited"), replyId: Schema.String });
const ReactionGiven = Schema.Struct({
  kind: Schema.Literal("reactionGiven"),
  target: ReactionTarget,
  emoji: Schema.String,
});
const DmSent = Schema.Struct({
  kind: Schema.Literal("dmSent"),
  messageId: Schema.String,
  toMemberId: Schema.String,
});
const DmViewed = Schema.Struct({ kind: Schema.Literal("dmViewed"), memberId: Schema.String });
const AgentConversationViewed = Schema.Struct({
  kind: Schema.Literal("agentConversationViewed"),
  conversationId: Schema.String,
});
const ChatMessageSent = Schema.Struct({
  kind: Schema.Literal("chatMessageSent"),
  messageId: Schema.String,
  teamId: Schema.String,
  postId: Schema.NullOr(Schema.String),
});
const ChatMessageEdited = Schema.Struct({
  kind: Schema.Literal("chatMessageEdited"),
  messageId: Schema.String,
  teamId: Schema.String,
});
const CircleViewed = Schema.Struct({
  kind: Schema.Literal("circleViewed"),
  teamId: Schema.String,
  view: CircleViewSchema,
});

export const RecentActivityEvent = Schema.Union(
  PostCreated,
  PostEdited,
  PostViewed,
  ReplyCreated,
  ReplyEdited,
  ReactionGiven,
  DmSent,
  DmViewed,
  AgentConversationViewed,
  ChatMessageSent,
  ChatMessageEdited,
  CircleViewed,
);
export type RecentActivityEvent = typeof RecentActivityEvent.Type;

const EpochMillis = Schema.Int;

const stamped = <Fields extends Schema.Struct.Fields>(event: Schema.Struct<Fields>) =>
  Schema.Struct({ ...event.fields, at: EpochMillis });

export const RecentActivityEntry = Schema.Union(
  stamped(PostCreated),
  stamped(PostEdited),
  stamped(PostViewed),
  stamped(ReplyCreated),
  stamped(ReplyEdited),
  stamped(ReactionGiven),
  stamped(DmSent),
  stamped(DmViewed),
  stamped(AgentConversationViewed),
  stamped(ChatMessageSent),
  stamped(ChatMessageEdited),
  stamped(CircleViewed),
);
export type RecentActivityEntry = typeof RecentActivityEntry.Type;

export const RecentActivityEntryJson = Schema.parseJson(RecentActivityEntry);
