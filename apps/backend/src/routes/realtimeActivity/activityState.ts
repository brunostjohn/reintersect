import type { ActivityState, CircleViewing, TypingScope } from "@reintersect/effect/schema";
import type { ConnectionState } from "./connections";
import { activityScopeKey, WATCHED_ACTIVITY_TYPING_SCOPES_CAP } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { RealtimeActivityAccessCache } from "#services/realtimeActivityAccessCache";
import {
  circleViewingAccessKey,
  focusedChatTeamId,
  resolveViewingCircle,
  syncViewingChatPresence,
} from "./circleViewing";
import { actorFor, advertisesOnline, watchedViewingPostIds } from "./connections";
import { resolveOnline, sendOnlineSnapshot, syncOnlinePresence } from "./online";
import { forgetUnwatchedSnapshots, syncNewlyWatched } from "./snapshots";
import { recordViewingTransitions } from "./viewingRecorder";

interface ApplyActivityStateOptions {
  readonly reindexConnection: (state: ConnectionState) => Effect.Effect<void>;
}

/** Authorization bound to a short TTL and the connection's current desired state. */
export const authorizeTypingScope = Effect.fn("realtimeActivity.authorizeTypingScope")(function* (
  scope: TypingScope,
  state: ConnectionState,
) {
  const access = yield* RealtimeActivityAccessCache;
  const allowed = yield* access.isTypingScopeAllowed(scope, state);
  if (!allowed) {
    yield* Effect.logDebug("Realtime activity typing scope rejected", { scope });
    return false;
  }
  return true;
});

/** De-dupe and authorize a desired set of watched typing scopes. */
const resolveWatchedTypingScopes = Effect.fn("realtimeActivity.resolveWatchedTypingScopes")(
  function* (scopes: readonly TypingScope[], state: ConnectionState) {
    const access = yield* RealtimeActivityAccessCache;
    const desired = new Map<string, TypingScope>();
    for (const scope of scopes) {
      if (desired.size >= WATCHED_ACTIVITY_TYPING_SCOPES_CAP) break;
      desired.set(activityScopeKey(scope, state.memberId), scope);
    }

    const allowed = yield* access.allowedTypingScopes(desired, state);
    yield* Effect.annotateCurrentSpan({
      allowedTypingScopeCount: allowed.size,
      desiredTypingScopeCount: desired.size,
    });
    const next = new Map<string, TypingScope>();
    for (const [scopeKey, scope] of desired) {
      if (allowed.has(scopeKey)) {
        next.set(scopeKey, scope);
      } else {
        yield* Effect.logDebug("Realtime activity typing scope rejected", { scope });
      }
    }
    return next;
  },
);

const accessibleObservedPostIds = Effect.fn("realtimeActivity.accessibleObservedPostIds")(
  function* (postIds: readonly string[], state: ConnectionState) {
    const access = yield* RealtimeActivityAccessCache;
    const observedPostIds = [...new Set(postIds)];
    const accessible = yield* access.accessiblePostIds(observedPostIds, state);
    yield* Effect.annotateCurrentSpan({
      accessibleObservedPostCount: accessible.size,
      desiredObservedPostCount: observedPostIds.length,
    });
    if (accessible.size < observedPostIds.length) {
      yield* Effect.logDebug("Ignoring inaccessible observed post ids", {
        ignored: observedPostIds.filter((id) => !accessible.has(id)),
      });
    }
    return accessible;
  },
);

const resolveViewingPostId = Effect.fn("realtimeActivity.resolveViewingPostId")(function* (
  desiredPostId: string | null,
  accessible: ReadonlySet<string>,
  state: ConnectionState,
) {
  if (desiredPostId === null) return null;
  const access = yield* RealtimeActivityAccessCache;
  const canView =
    accessible.has(desiredPostId) || (yield* access.isPostAccessible(desiredPostId, state));
  if (!canView) {
    yield* Effect.logDebug("Ignoring inaccessible viewing post", { postId: desiredPostId });
    return null;
  }

  return desiredPostId;
});

const resolveViewingDmMemberId = Effect.fn("realtimeActivity.resolveViewingDmMemberId")(function* (
  desiredMemberId: string | null,
  state: ConnectionState,
) {
  if (desiredMemberId === null) return null;
  const access = yield* RealtimeActivityAccessCache;
  const scope = { kind: "message", memberId: desiredMemberId } as const;
  if (!(yield* access.isTypingScopeAllowed(scope, state))) {
    yield* Effect.logDebug("Ignoring inaccessible viewing message conversation", {
      memberId: desiredMemberId,
    });
    return null;
  }

  return desiredMemberId;
});

const resolveViewingAgentConversationId = Effect.fn(
  "realtimeActivity.resolveViewingAgentConversationId",
)(function* (desiredConversationId: string | null, state: ConnectionState) {
  if (desiredConversationId === null) return null;
  const access = yield* RealtimeActivityAccessCache;
  if (!(yield* access.isAgentConversationAccessible(desiredConversationId, state))) {
    yield* Effect.logDebug("Ignoring inaccessible viewing agent conversation", {
      conversationId: desiredConversationId,
    });
    return null;
  }

  return desiredConversationId;
});

interface PruneAccessForStateOptions {
  readonly accessiblePostIds: ReadonlySet<string>;
  readonly state: ConnectionState;
  readonly viewingAgentConversationId: string | null;
  readonly viewingCircle: CircleViewing | null;
  readonly viewingDmMemberId: string | null;
  readonly viewingPostId: string | null;
  readonly watchedTypingScopes: ReadonlyMap<string, TypingScope>;
}

const pruneAccessForState = Effect.fn("realtimeActivity.pruneAccessForState")(function* ({
  accessiblePostIds,
  viewingPostId,
  viewingAgentConversationId,
  viewingCircle,
  viewingDmMemberId,
  watchedTypingScopes,
  state,
}: PruneAccessForStateOptions) {
  const access = yield* RealtimeActivityAccessCache;

  const keptPostAccess = new Set(accessiblePostIds);
  if (viewingPostId) keptPostAccess.add(viewingPostId);

  const keptTypingAccess = new Set(watchedTypingScopes.keys());
  if (state.activeTyping) keptTypingAccess.add(state.activeTyping.scopeKey);
  if (viewingDmMemberId) {
    keptTypingAccess.add(
      activityScopeKey({ kind: "message", memberId: viewingDmMemberId }, state.memberId),
    );
  }
  if (viewingCircle) keptTypingAccess.add(circleViewingAccessKey(viewingCircle, state));

  const keptAgentConversationAccess = new Set<string>();
  if (viewingAgentConversationId) keptAgentConversationAccess.add(viewingAgentConversationId);

  yield* access.pruneConnectionAccess(state, {
    agentConversationIds: keptAgentConversationAccess,
    postIds: keptPostAccess,
    typingScopeKeys: keptTypingAccess,
  });
});

const syncViewingPresence = Effect.fn("realtimeActivity.syncViewingPresence")(function* (
  previousPostId: string | null,
  nextPostId: string | null,
  state: ConnectionState,
) {
  const activity = yield* RealtimeActivityService;

  if (previousPostId && previousPostId !== nextPostId) {
    yield* activity.stopViewing({
      postId: previousPostId,
      actor: actorFor(state),
      orgId: state.orgId,
    });
  }

  if (!nextPostId) {
    return;
  }

  yield* activity.pulseViewing({
    postId: nextPostId,
    actor: actorFor(state),
    orgId: state.orgId,
    silent: previousPostId === nextPostId,
  });
});

const syncViewingDmPresence = Effect.fn("realtimeActivity.syncViewingDmPresence")(function* (
  previousMemberId: string | null,
  nextMemberId: string | null,
  state: ConnectionState,
) {
  const activity = yield* RealtimeActivityService;

  if (previousMemberId && previousMemberId !== nextMemberId) {
    state.viewingDmMemberId = null;
    yield* activity.stopMessageViewing({
      memberId: previousMemberId,
      actor: actorFor(state),
    });
  }

  state.viewingDmMemberId = nextMemberId;
  if (!nextMemberId) return;

  yield* activity.pulseMessageViewing({
    memberId: nextMemberId,
    actor: actorFor(state),
  });
});

const syncViewingAgentConversationPresence = Effect.fn(
  "realtimeActivity.syncViewingAgentConversationPresence",
)(function* (
  previousConversationId: string | null,
  nextConversationId: string | null,
  state: ConnectionState,
) {
  const activity = yield* RealtimeActivityService;

  if (previousConversationId && previousConversationId !== nextConversationId) {
    state.viewingAgentConversationId = null;
    yield* activity.stopAgentConversationViewing({
      conversationId: previousConversationId,
      actor: actorFor(state),
    });
  }

  state.viewingAgentConversationId = nextConversationId;
  if (!nextConversationId) return;

  yield* activity.pulseAgentConversationViewing({
    conversationId: nextConversationId,
    actor: actorFor(state),
  });
});

const syncFocusedPresence = Effect.fn("realtimeActivity.syncFocusedPresence")(function* (
  wasFocused: boolean,
  focused: boolean,
  state: ConnectionState,
) {
  const activity = yield* RealtimeActivityService;

  if (wasFocused && !focused) {
    yield* activity.stopFocused({ actor: actorFor(state) });
    return;
  }

  if (focused) {
    yield* activity.pulseFocused({ actor: actorFor(state) });
  }
});

/** Validate a desired activity state and reconcile the connection towards it. */
export const applyActivityState = Effect.fn("realtimeActivity.applyActivityState")(function* (
  desiredState: ActivityState,
  state: ConnectionState,
  options: ApplyActivityStateOptions,
) {
  const { reindexConnection } = options;

  const wasFocused = state.focused;
  const wasOnline = state.online;
  const previousLease = { advertised: advertisesOnline(state), idle: state.idle };
  const desiredOnline = desiredState.online === true;
  const previousViewingDmMemberId = state.viewingDmMemberId;
  const desiredViewingDmMemberId = desiredState.focused ? desiredState.viewingDmMemberId : null;
  const previousViewingAgentConversationId = state.viewingAgentConversationId;
  const desiredViewingAgentConversationId = desiredState.focused
    ? desiredState.viewingAgentConversationId
    : null;
  const previousViewingChatTeamId = state.viewingChatTeamId;
  const desiredViewingChatTeamId = focusedChatTeamId(
    desiredState.focused,
    desiredState.viewingCircle,
  );
  // Advance unauthenticated heartbeat state synchronously before any fallible
  // Redis or access operation. Failed cleanup is then repaired by TTL without
  // a heartbeat resurrecting stale focused/DM presence.
  state.focused = desiredState.focused;
  state.online = wasOnline && desiredOnline;
  state.idle = desiredState.idle === true;
  if (previousViewingDmMemberId !== desiredViewingDmMemberId) {
    state.viewingDmMemberId = null;
  }
  if (previousViewingAgentConversationId !== desiredViewingAgentConversationId) {
    state.viewingAgentConversationId = null;
  }
  if (previousViewingChatTeamId !== desiredViewingChatTeamId) {
    state.viewingChatTeamId = null;
  }

  yield* syncFocusedPresence(wasFocused, desiredState.focused, state);
  state.online = yield* resolveOnline(desiredOnline, state);
  if (!wasOnline && state.online) state.lastSentOnline = null;
  yield* syncOnlinePresence(previousLease, state);
  const nextViewingDmMemberId = yield* resolveViewingDmMemberId(desiredViewingDmMemberId, state);
  yield* syncViewingDmPresence(previousViewingDmMemberId, nextViewingDmMemberId, state);
  const nextViewingAgentConversationId = yield* resolveViewingAgentConversationId(
    desiredViewingAgentConversationId,
    state,
  );
  yield* syncViewingAgentConversationPresence(
    previousViewingAgentConversationId,
    nextViewingAgentConversationId,
    state,
  );
  const nextViewingCircle = yield* resolveViewingCircle(desiredState.viewingCircle, state);
  yield* syncViewingChatPresence({
    previousTeamId: previousViewingChatTeamId,
    nextTeamId: focusedChatTeamId(desiredState.focused, nextViewingCircle),
    state,
  });
  const previouslyWatchedViewing = watchedViewingPostIds(state);
  const previousWatchedTypingScopes = new Map(state.watchedTypingScopes);
  const accessible = yield* accessibleObservedPostIds(desiredState.observedPostIds, state);
  const nextWatchedTypingScopes = yield* resolveWatchedTypingScopes(
    desiredState.watchedTypingScopes,
    state,
  );
  const previousViewingPostId = state.viewingPostId;
  const nextViewingPostId = yield* resolveViewingPostId(
    desiredState.viewingPostId,
    accessible,
    state,
  );
  yield* Effect.annotateCurrentSpan({
    desiredObservedPostCount: desiredState.observedPostIds.length,
    desiredTypingScopeCount: desiredState.watchedTypingScopes.length,
    focused: desiredState.focused,
    online: state.online,
    idle: state.idle,
    invisible: state.invisible,
    hasViewingPost: nextViewingPostId !== null,
    hasViewingMessage: nextViewingDmMemberId !== null,
    hasViewingAgentConversation: nextViewingAgentConversationId !== null,
    hasViewingCircle: nextViewingCircle !== null,
    hasViewingChat: state.viewingChatTeamId !== null,
    nextObservedPostCount: accessible.size,
    nextTypingScopeCount: nextWatchedTypingScopes.size,
  });

  yield* syncViewingPresence(previousViewingPostId, nextViewingPostId, state);
  yield* recordViewingTransitions(state, {
    nextViewingAgentConversationId,
    nextViewingCircle,
    nextViewingDmMemberId,
    nextViewingPostId,
  });

  state.observedPostIds = accessible;
  state.watchedTypingScopes = nextWatchedTypingScopes;
  state.viewingPostId = nextViewingPostId;

  yield* reindexConnection(state);
  yield* pruneAccessForState({
    accessiblePostIds: accessible,
    state,
    viewingAgentConversationId: nextViewingAgentConversationId,
    viewingCircle: nextViewingCircle,
    viewingDmMemberId: nextViewingDmMemberId,
    viewingPostId: nextViewingPostId,
    watchedTypingScopes: nextWatchedTypingScopes,
  });
  forgetUnwatchedSnapshots(
    previousWatchedTypingScopes,
    nextWatchedTypingScopes,
    previouslyWatchedViewing,
    state,
  );

  yield* syncNewlyWatched(
    state,
    new Set(previousWatchedTypingScopes.keys()),
    previouslyWatchedViewing,
  );
  yield* sendOnlineSnapshot(state).pipe(Effect.when(() => !wasOnline && state.online));
});
