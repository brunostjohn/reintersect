import type { TypingScope } from "@reintersect/effect/schema";
import type { Scope } from "effect";
import type { ConnectionState } from "./connections";
import {
  activityScopeKey,
  memberStatusScopeKey,
  ONLINE_SCOPE_KEY,
} from "@reintersect/effect/schema";
import { watchedViewingPostIds } from "./connections";

export interface OrgBroker {
  readonly orgId: string;
  readonly scope: Scope.CloseableScope;
  readonly connections: Set<ConnectionState>;
  readonly connectionsByScopeKey: Map<string, Set<ConnectionState>>;
  readonly scopeKeysByConnection: Map<ConnectionState, Set<string>>;
  /** Scope keys invalidated since the last flush. */
  readonly pendingScopeKeys: Set<string>;
  /** Whether a coalesced flush is waiting or running. */
  flushScheduled: boolean;
}

export interface TypingWatcher {
  readonly state: ConnectionState;
  readonly scope: TypingScope;
}

export interface ViewingWatcher {
  readonly state: ConnectionState;
  readonly postId: string;
}

const viewingScopeKey = (postId: string) => activityScopeKey({ kind: "postViewing", postId }, "");

const scopeKeysFor = (state: ConnectionState) => {
  const scopeKeys = new Set(state.watchedTypingScopes.keys());
  for (const postId of watchedViewingPostIds(state)) {
    scopeKeys.add(viewingScopeKey(postId));
  }
  if (state.online) {
    scopeKeys.add(ONLINE_SCOPE_KEY);
    scopeKeys.add(memberStatusScopeKey(state.memberId));
  }
  return scopeKeys;
};

const addScopeIndex = (org: OrgBroker, scopeKey: string, state: ConnectionState) => {
  const connections = org.connectionsByScopeKey.get(scopeKey) ?? new Set<ConnectionState>();
  connections.add(state);
  org.connectionsByScopeKey.set(scopeKey, connections);
};

const removeScopeIndex = (org: OrgBroker, scopeKey: string, state: ConnectionState) => {
  const connections = org.connectionsByScopeKey.get(scopeKey);
  if (!connections) return;
  connections.delete(state);
  if (connections.size === 0) org.connectionsByScopeKey.delete(scopeKey);
};

export const reindexConnection = (org: OrgBroker, state: ConnectionState) => {
  const previous = org.scopeKeysByConnection.get(state) ?? new Set<string>();
  const next = scopeKeysFor(state);

  for (const scopeKey of previous) {
    if (!next.has(scopeKey)) removeScopeIndex(org, scopeKey, state);
  }
  for (const scopeKey of next) {
    if (!previous.has(scopeKey)) addScopeIndex(org, scopeKey, state);
  }

  if (next.size === 0) {
    org.scopeKeysByConnection.delete(state);
  } else {
    org.scopeKeysByConnection.set(state, next);
  }
};

export const removeConnectionIndexes = (org: OrgBroker, state: ConnectionState) => {
  const previous = org.scopeKeysByConnection.get(state);
  if (!previous) return;

  previous.forEach((scopeKey) => {
    removeScopeIndex(org, scopeKey, state);
  });

  org.scopeKeysByConnection.delete(state);
};

export const typingWatchersFor = (connections: Iterable<ConnectionState>, scopeKey: string) => {
  const watchers: TypingWatcher[] = [];

  for (const state of connections) {
    const scope = state.watchedTypingScopes.get(scopeKey);
    if (scope) watchers.push({ state, scope });
  }
  return watchers;
};

export const viewingWatchersFor = (connections: Iterable<ConnectionState>, scopeKey: string) => {
  const watchers: ViewingWatcher[] = [];
  for (const state of connections) {
    for (const postId of watchedViewingPostIds(state)) {
      if (viewingScopeKey(postId) === scopeKey) watchers.push({ state, postId });
    }
  }
  return watchers;
};
