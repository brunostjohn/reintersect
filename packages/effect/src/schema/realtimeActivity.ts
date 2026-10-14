import { Duration, Schema } from "effect";
import { CIRCLE_VIEWS } from "./permalinkUrls";

export const OBSERVED_ACTIVITY_POSTS_CAP = 30;
export const WATCHED_ACTIVITY_TYPING_SCOPES_CAP = 30;
export const REALTIME_ACTIVITY_FOCUS_TTL = Duration.seconds(45);
export const REALTIME_ACTIVITY_VIEWING_TTL = Duration.seconds(45);
export const ONLINE_TTL = Duration.seconds(45);
export const ONLINE_RELEASE_GRACE = Duration.seconds(10);
export const ONLINE_SCOPE_KEY = "online";

/** Typing entries older than this are considered stale. */
export const TYPING_TTL = Duration.seconds(10);

export const REALTIME_ACTIVITY_KEY_PREFIX = "reintersect::presence";

/**
 * Realtime activity scopes.
 *
 * A scope identifies where a typing/viewing signal belongs. Scopes are sent by
 * clients as command payloads and echoed back inside snapshots.
 */

export const MessageTypingScopeSchema = Schema.Struct({
  kind: Schema.Literal("message"),
  /** The other member in the DM conversation (not the actor). */
  memberId: Schema.String,
});

export const PostTypingScopeSchema = Schema.Struct({
  kind: Schema.Literal("post"),
  postId: Schema.String,
});

export const ReplyTypingScopeSchema = Schema.Struct({
  kind: Schema.Literal("reply"),
  postId: Schema.String,
  /** Top-level comment the thread reply belongs to. */
  commentId: Schema.String,
});

export const AgentConversationTypingScopeSchema = Schema.Struct({
  kind: Schema.Literal("agentConversation"),
  conversationId: Schema.String,
});

export const CircleTypingScopeSchema = Schema.Struct({
  kind: Schema.Literal("circle"),
  teamId: Schema.String,
});

export const TypingScopeSchema = Schema.Union(
  MessageTypingScopeSchema,
  PostTypingScopeSchema,
  ReplyTypingScopeSchema,
  AgentConversationTypingScopeSchema,
  CircleTypingScopeSchema,
);

export type TypingScope = Schema.Schema.Type<typeof TypingScopeSchema>;

export const ViewingScopeSchema = Schema.Struct({
  kind: Schema.Literal("postViewing"),
  postId: Schema.String,
});

export type ViewingScope = Schema.Schema.Type<typeof ViewingScopeSchema>;

export const CircleViewSchema = Schema.Literal(...CIRCLE_VIEWS);

export const CircleViewingSchema = Schema.Struct({
  teamId: Schema.String,
  view: CircleViewSchema,
});

export type CircleViewing = Schema.Schema.Type<typeof CircleViewingSchema>;

export const circleViewingKey = ({ teamId, view }: CircleViewing) => `${teamId}:${view}`;

export const ActivityScopeSchema = Schema.Union(TypingScopeSchema, ViewingScopeSchema);

export type ActivityScope = Schema.Schema.Type<typeof ActivityScopeSchema>;

/** Stream control event emitted after the listener is registered and initialized. */
export const ActivityReadySchema = Schema.Struct({
  kind: Schema.Literal("activityReady"),
});

export type ActivityReady = Schema.Schema.Type<typeof ActivityReadySchema>;

/**
 * Presence snapshots streamed to clients. No actor-level "started/stopped"
 * events are ever exposed.
 */

export const TypingSnapshotSchema = Schema.Struct({
  kind: Schema.Literal("typingSnapshot"),
  scope: TypingScopeSchema,
  /** Distinct member ids currently typing in the scope, excluding the receiver. */
  memberIds: Schema.Array(Schema.String),
});

export type TypingSnapshot = Schema.Schema.Type<typeof TypingSnapshotSchema>;

export const ViewingSnapshotSchema = Schema.Struct({
  kind: Schema.Literal("viewingSnapshot"),
  postId: Schema.String,
  /** Distinct member ids currently viewing the post, excluding the receiver. */
  memberIds: Schema.Array(Schema.String),
});

export type ViewingSnapshot = Schema.Schema.Type<typeof ViewingSnapshotSchema>;

export const OnlineSnapshotSchema = Schema.Struct({
  kind: Schema.Literal("onlineSnapshot"),
  memberIds: Schema.Array(Schema.String),
  idleMemberIds: Schema.optional(Schema.Array(Schema.String)),
});

export type OnlineSnapshot = Schema.Schema.Type<typeof OnlineSnapshotSchema>;

export const OnlineChangedSchema = Schema.Struct({
  kind: Schema.Literal("onlineChanged"),
  onlineMemberIds: Schema.Array(Schema.String),
  offlineMemberIds: Schema.Array(Schema.String),
  idleMemberIds: Schema.optional(Schema.Array(Schema.String)),
  activeMemberIds: Schema.optional(Schema.Array(Schema.String)),
});

export type OnlineChanged = Schema.Schema.Type<typeof OnlineChangedSchema>;

export const ActivitySnapshotSchema = Schema.Union(
  TypingSnapshotSchema,
  ViewingSnapshotSchema,
  OnlineSnapshotSchema,
  OnlineChangedSchema,
);

export type ActivitySnapshot = Schema.Schema.Type<typeof ActivitySnapshotSchema>;

export const ActivityStreamEventSchema = Schema.Union(ActivityReadySchema, ActivitySnapshotSchema);

export type ActivityStreamEvent = Schema.Schema.Type<typeof ActivityStreamEventSchema>;

export const ActivityStateSchema = Schema.Struct({
  observedPostIds: Schema.Array(Schema.String).pipe(Schema.maxItems(OBSERVED_ACTIVITY_POSTS_CAP)),
  watchedTypingScopes: Schema.Array(TypingScopeSchema).pipe(
    Schema.maxItems(WATCHED_ACTIVITY_TYPING_SCOPES_CAP),
  ),
  viewingPostId: Schema.NullOr(Schema.String),
  viewingCircle: Schema.optional(Schema.NullOr(CircleViewingSchema)),
  online: Schema.optional(Schema.Boolean),
  idle: Schema.optional(Schema.Boolean),
  // Rollout compat (owner: Bruno): dashboards built before these fields
  // existed omit them, and a required decode would kill their presence
  // streams into a reconnect loop. Remove the defaults once the deploy
  // that introduced them has saturated.
  focused: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  viewingDmMemberId: Schema.optionalWith(Schema.NullOr(Schema.String), { default: () => null }),
  viewingAgentConversationId: Schema.optionalWith(Schema.NullOr(Schema.String), {
    default: () => null,
  }),
});

export type ActivityState = Schema.Schema.Type<typeof ActivityStateSchema>;

/** Canonical DM pair ordering used in scope keys and Redis keys. */
export const canonicalDmPair = (memberIdA: string, memberIdB: string): [string, string] =>
  memberIdA < memberIdB ? [memberIdA, memberIdB] : [memberIdB, memberIdA];

/** Redis ZSET shared by both participants while either is actively viewing their DM. */
export const messageViewingRedisKey = (memberIdA: string, memberIdB: string) => {
  const [low, high] = canonicalDmPair(memberIdA, memberIdB);
  return `${REALTIME_ACTIVITY_KEY_PREFIX}::messages::dm::{${low}}:{${high}}::viewing`;
};

export const agentConversationViewingRedisKey = (conversationId: string) =>
  `${REALTIME_ACTIVITY_KEY_PREFIX}::agentConversation::{${conversationId}}::viewing`;

export const circleChatViewingRedisKey = (teamId: string) =>
  `${REALTIME_ACTIVITY_KEY_PREFIX}::circle::{${teamId}}::chat::viewing`;

export const agentConversationTypingRedisKey = (conversationId: string) =>
  `${REALTIME_ACTIVITY_KEY_PREFIX}::agentConversation::{${conversationId}}::typing`;

/** Redis ZSET containing the member's focused dashboard connection instances. */
export const memberFocusedRedisKey = (memberId: string) =>
  `${REALTIME_ACTIVITY_KEY_PREFIX}::member::{${memberId}}::focused`;

export const orgOnlineRedisKey = (orgId: string) =>
  `${REALTIME_ACTIVITY_KEY_PREFIX}::org::{${orgId}}::online`;

export const orgIdleRedisKey = (orgId: string) =>
  `${REALTIME_ACTIVITY_KEY_PREFIX}::org::{${orgId}}::idle`;

export const memberStatusScopeKey = (memberId: string) => `member:${memberId}:status`;

export const isMemberStatusScopeKey = (scopeKey: string) =>
  scopeKey.startsWith("member:") && scopeKey.endsWith(":status");

/**
 * Redis ZSET key for a typing scope. DM keys are canonicalized over both
 * members of the conversation so either side resolves to the same key.
 */
export const typingRedisKey = (scope: TypingScope, selfMemberId: string): string => {
  switch (scope.kind) {
    case "message": {
      const [low, high] = canonicalDmPair(scope.memberId, selfMemberId);
      return `${REALTIME_ACTIVITY_KEY_PREFIX}::messages::dm::{${low}}:{${high}}::typing`;
    }
    case "post":
      return `${REALTIME_ACTIVITY_KEY_PREFIX}::post::{${scope.postId}}::typing`;
    case "reply":
      return `${REALTIME_ACTIVITY_KEY_PREFIX}::post::{${scope.postId}}::comment::{${scope.commentId}}::typing`;
    case "agentConversation":
      return `${REALTIME_ACTIVITY_KEY_PREFIX}::agentConversation::{${scope.conversationId}}::typing`;
    case "circle":
      return `${REALTIME_ACTIVITY_KEY_PREFIX}::circle::{${scope.teamId}}::typing`;
  }
};

/** Redis ZSET key for members viewing a post. */
export const viewingRedisKey = (postId: string): string =>
  `${REALTIME_ACTIVITY_KEY_PREFIX}::post::{${postId}}::viewing`;

/** Org-wide pub/sub channel carrying scope-key invalidation payloads. */
export const orgActivityChannel = (orgId: string): string =>
  `${REALTIME_ACTIVITY_KEY_PREFIX}::org::{${orgId}}`;

/** Wire format published on the org activity channel; decoded by the broker. */
export const ActivityInvalidationSchema = Schema.Struct({ scopeKey: Schema.String });

export interface PresenceInstanceMemberOptions {
  memberId: string;
  connectionId: string;
}

export const presenceInstanceMember = ({ memberId, connectionId }: PresenceInstanceMemberOptions) =>
  `${memberId}:${connectionId}`;

/**
 * Canonical scope key, used as the org-channel invalidation payload and for
 * client-side snapshot indexing. DM scopes are conversation-scoped, so the key
 * is canonicalized over both members regardless of direction.
 */
export const activityScopeKey = (scope: ActivityScope, selfMemberId: string): string => {
  switch (scope.kind) {
    case "message": {
      const [low, high] = canonicalDmPair(scope.memberId, selfMemberId);
      return `messages:dm:${low}:${high}:typing`;
    }
    case "post":
      return `post:${scope.postId}:typing`;
    case "reply":
      return `post:${scope.postId}:comment:${scope.commentId}:typing`;
    case "agentConversation":
      return `agentConversation:${scope.conversationId}:typing`;
    case "circle":
      return `circle:${scope.teamId}:typing`;
    case "postViewing":
      return `post:${scope.postId}:viewing`;
  }
};
