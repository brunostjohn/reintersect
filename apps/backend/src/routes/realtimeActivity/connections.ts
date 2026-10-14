import type { ActivityStreamEvent, TypingScope } from "@reintersect/effect/schema";
import type { Mailbox } from "effect";
import type { ActivityBroker } from "./broker";
import { createId } from "@paralleldrive/cuid2";
import { Effect, Option } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { RealtimeActivityAccessCache } from "#services/realtimeActivityAccessCache";

export interface SessionInfo {
  memberId: string;
  orgId: string;
  userId: string;
}

/** The single typing scope a connection is actively typing in. */
export interface ActiveTyping {
  readonly scopeKey: string;
  readonly scope: TypingScope;
}

export interface ConnectionState {
  /** Server-generated id used in Redis instance members; never trusted from clients. */
  connectionId: string;
  memberId: string;
  orgId: string;
  userId: string;
  /** Whether this dashboard connection currently owns browser focus. */
  focused: boolean;
  online: boolean;
  idle: boolean;
  invisible: boolean;
  /** Validated post ids the client renders previews for. */
  observedPostIds: ReadonlySet<string>;
  /** Validated post the client has open in a full post view (and is visible). */
  viewingPostId: string | null;
  /** Validated member whose DM conversation the client currently has open and visible. */
  viewingDmMemberId: string | null;
  /** Validated agent conversation the client currently has open and visible. */
  viewingAgentConversationId: string | null;
  viewingChatTeamId: string | null;
  /** Last targets written to the member's recent activity; blur and refocus never re-record. */
  lastRecordedViewingPostId: string | null;
  lastRecordedDmMemberId: string | null;
  lastRecordedAgentConversationId: string | null;
  lastRecordedCircleView: string | null;
  /** Typing scopes the client wants snapshots for, keyed by scope key. Validated. */
  watchedTypingScopes: Map<string, TypingScope>;
  /**
   * The typing scope this connection is actively typing in, if any. A member
   * can only type in one place at a time; a pulse for a new scope stops the
   * previous one.
   */
  activeTyping: ActiveTyping | null;
  /** Change suppression: last sent typing member ids per scope key. */
  lastSentTyping: Map<string, readonly string[]>;
  /** Change suppression: last sent viewing member ids per post id. */
  lastSentViewing: Map<string, readonly string[]>;
  lastSentOnline: OnlinePresenceView | null;
  mailbox: Mailbox.Mailbox<ActivityStreamEvent>;
}

export interface OnlinePresenceView {
  readonly memberIds: ReadonlySet<string>;
  readonly idleMemberIds: ReadonlySet<string>;
}

export const advertisesOnline = (state: ConnectionState) => state.online && !state.invisible;

export const actorFor = (state: ConnectionState) => ({
  memberId: state.memberId,
  connectionId: state.connectionId,
});

/** Post ids whose viewing counts this connection watches. */
export const watchedViewingPostIds = (state: ConnectionState): Set<string> => {
  const ids = new Set(state.observedPostIds);
  if (state.viewingPostId) ids.add(state.viewingPostId);
  return ids;
};

const makeState = (
  { memberId, orgId, userId }: SessionInfo,
  mailbox: Mailbox.Mailbox<ActivityStreamEvent>,
): ConnectionState => ({
  connectionId: createId(),
  memberId,
  orgId,
  userId,
  focused: false,
  online: false,
  idle: false,
  invisible: false,
  observedPostIds: new Set(),
  viewingPostId: null,
  viewingDmMemberId: null,
  viewingAgentConversationId: null,
  viewingChatTeamId: null,
  lastRecordedViewingPostId: null,
  lastRecordedDmMemberId: null,
  lastRecordedAgentConversationId: null,
  lastRecordedCircleView: null,
  watchedTypingScopes: new Map(),
  activeTyping: null,
  lastSentTyping: new Map(),
  lastSentViewing: new Map(),
  lastSentOnline: null,
  mailbox,
});

/**
 * Connection lifecycle: a per-process registry of `ConnectionState`s keyed by
 * RPC client id. State is created only by `ListenActivity` (`register`) and
 * torn down only by its stream finalizer, so every state has a live mailbox
 * and cleanup needs no timers. Commands look states up with `get` and no-op
 * when the listener isn't up yet.
 */
export const makeConnectionRegistry = Effect.fn("realtimeActivity.makeConnectionRegistry")(
  function* (broker: Pick<ActivityBroker, "detach">) {
    const activity = yield* RealtimeActivityService;
    const access = yield* RealtimeActivityAccessCache;

    const connections = new Map<number, ConnectionState>();

    /** Stops the active typing scope (if any) and removes its Redis signal. */
    const stopActiveTyping = Effect.fn("realtimeActivity.stopActiveTyping")(function* (
      state: ConnectionState,
    ) {
      const active = state.activeTyping;
      if (!active) return;
      yield* activity.stopTyping({
        scope: active.scope,
        actor: actorFor(state),
        orgId: state.orgId,
      });
      if (state.activeTyping?.scopeKey === active.scopeKey) {
        state.activeTyping = null;
      }
    });

    const finalizeCleanup = Effect.fn("realtimeActivity.finalizeConnectionCleanup")(function* (
      state: ConnectionState,
    ) {
      yield* access.clearConnectionAccess(state);
    });

    const removeEphemeralState = Effect.fn("realtimeActivity.removeEphemeralState")(function* (
      state: ConnectionState,
    ) {
      const {
        focused,
        online,
        viewingPostId,
        viewingDmMemberId,
        viewingAgentConversationId,
        viewingChatTeamId,
      } = state;
      // Cleanup failures are repaired by TTL. Advance heartbeat-owned state
      // first so a closing connection can never renew a stale signal.
      state.focused = false;
      state.online = false;
      state.viewingDmMemberId = null;
      state.viewingAgentConversationId = null;
      state.viewingChatTeamId = null;

      yield* broker.detach(state);
      yield* stopActiveTyping(state).pipe(
        Effect.catchAll((cause) =>
          Effect.logError("Failed to stop realtime activity typing during cleanup", { cause }),
        ),
      );
      if (viewingPostId) {
        yield* activity
          .stopViewing({
            postId: viewingPostId,
            actor: actorFor(state),
            orgId: state.orgId,
          })
          .pipe(
            Effect.tap(() =>
              Effect.sync(() => {
                if (state.viewingPostId === viewingPostId) state.viewingPostId = null;
              }),
            ),
            Effect.catchAll((cause) =>
              Effect.logError("Failed to stop realtime activity viewing during cleanup", { cause }),
            ),
          );
      }
      if (viewingDmMemberId) {
        yield* activity
          .stopMessageViewing({
            memberId: viewingDmMemberId,
            actor: actorFor(state),
          })
          .pipe(
            Effect.catchAll((cause) =>
              Effect.logError("Failed to stop realtime activity DM viewing during cleanup", {
                cause,
              }),
            ),
          );
      }
      if (viewingAgentConversationId) {
        yield* activity
          .stopAgentConversationViewing({
            conversationId: viewingAgentConversationId,
            actor: actorFor(state),
          })
          .pipe(
            Effect.catchAll((cause) =>
              Effect.logError(
                "Failed to stop realtime activity agent conversation viewing during cleanup",
                { cause },
              ),
            ),
          );
      }
      if (viewingChatTeamId) {
        yield* activity
          .stopCircleChatViewing({ teamId: viewingChatTeamId, actor: actorFor(state) })
          .pipe(
            Effect.catchAll((cause) =>
              Effect.logError(
                "Failed to stop realtime activity circle chat viewing during cleanup",
                {
                  cause,
                },
              ),
            ),
          );
      }
      if (focused) {
        yield* activity
          .stopFocused({ actor: actorFor(state) })
          .pipe(
            Effect.catchAll((cause) =>
              Effect.logError("Failed to stop realtime activity focus during cleanup", { cause }),
            ),
          );
      }
      if (online) {
        yield* activity
          .releaseOnline({ actor: actorFor(state), orgId: state.orgId })
          .pipe(
            Effect.catchAll((cause) =>
              Effect.logError("Failed to release online presence during cleanup", { cause }),
            ),
          );
      }
    });

    /** Remove this connection's ephemeral Redis state. Used on socket close. */
    const cleanupConnection = Effect.fn("realtimeActivity.cleanupConnection")(function* (
      clientId: number,
      state: ConnectionState,
    ) {
      // Retire the connection before cleanup awaits so a concurrent
      // SetActivityState no-ops instead of re-pulsing presence after the
      // removal below, which would suppress push until the TTL expires.
      if (connections.get(clientId) === state) connections.delete(clientId);
      yield* removeEphemeralState(state).pipe(Effect.ensuring(finalizeCleanup(state)));
    });

    /** Create state for a new listener, replacing any stale state for the client id. */
    const register = Effect.fn("realtimeActivity.register")(function* (
      clientId: number,
      session: SessionInfo,
      mailbox: Mailbox.Mailbox<ActivityStreamEvent>,
    ) {
      const existing = connections.get(clientId);
      if (existing) yield* cleanupConnection(clientId, existing);

      const state = makeState(session, mailbox);
      connections.set(clientId, state);
      return state;
    });

    /** Look up the listener's state for a command; `None` when not listening. */
    const get = (clientId: number, session: SessionInfo) => {
      const state = connections.get(clientId);
      const sameSession =
        state &&
        state.memberId === session.memberId &&
        state.orgId === session.orgId &&
        state.userId === session.userId;
      return sameSession ? Option.some(state) : Option.none<ConnectionState>();
    };

    return {
      cleanupConnection,
      get,
      register,
      stopActiveTyping,
    } as const;
  },
);
