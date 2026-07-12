import type { TypingScope } from "@reintersect/effect/schema";
import type { ConnectionState } from "./connections";
import { activityScopeKey } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { RealtimeActivityService } from "@/services/realtimeActivity";
import { watchedViewingPostIds } from "./connections";

/** Order-insensitive equality for distinct member id lists. */
const sameMemberIds = (previous: readonly string[], next: readonly string[]) => {
  if (previous.length !== next.length) return false;
  const previousSet = new Set(previous);
  return next.every((memberId) => previousSet.has(memberId));
};

/**
 * Adjust a raw typing member list for one receiver and send it if it differs
 * from the last sent snapshot. Initial empty snapshots are recorded but not
 * sent: typing only sends an empty list on a non-empty to empty transition.
 */
export const offerTypingSnapshot = Effect.fn("realtimeActivity.offerTypingSnapshot")(function* (
  state: ConnectionState,
  scope: TypingScope,
  scopeKey: string,
  rawMemberIds: readonly string[],
) {
  const memberIds = rawMemberIds.filter((memberId) => memberId !== state.memberId);
  const previous = state.lastSentTyping.get(scopeKey);
  if (previous && sameMemberIds(previous, memberIds)) return false;
  state.lastSentTyping.set(scopeKey, memberIds);
  if (previous === undefined && memberIds.length === 0) return false;
  yield* state.mailbox.offer({ kind: "typingSnapshot", scope, memberIds });
  return true;
});

/**
 * Adjust a raw viewing member list for one receiver and send it if it changed.
 * Initial empty snapshots are recorded but not sent; clients default to empty.
 */
export const offerViewingSnapshot = Effect.fn("realtimeActivity.offerViewingSnapshot")(function* (
  state: ConnectionState,
  postId: string,
  rawMemberIds: readonly string[],
) {
  const memberIds = rawMemberIds.filter((memberId) => memberId !== state.memberId);
  const previous = state.lastSentViewing.get(postId);
  if (previous && sameMemberIds(previous, memberIds)) return false;
  state.lastSentViewing.set(postId, memberIds);
  if (previous === undefined && memberIds.length === 0) return false;
  yield* state.mailbox.offer({ kind: "viewingSnapshot", postId, memberIds });
  return true;
});

/** Fetch and (if changed) send the typing snapshot for one scope. */
export const sendTypingIfChanged = Effect.fn("realtimeActivity.sendTypingIfChanged")(function* (
  state: ConnectionState,
  scope: TypingScope,
) {
  const activity = yield* RealtimeActivityService;
  const rawMemberIds = yield* activity.typingMembers(scope, state.memberId);
  yield* offerTypingSnapshot(state, scope, activityScopeKey(scope, state.memberId), rawMemberIds);
});

/** Fetch and (if changed) send the viewing snapshot for one post. */
export const sendViewingIfChanged = Effect.fn("realtimeActivity.sendViewingIfChanged")(function* (
  state: ConnectionState,
  postId: string,
) {
  const activity = yield* RealtimeActivityService;
  const rawMemberIds = yield* activity.viewingMembers(postId);
  yield* offerViewingSnapshot(state, postId, rawMemberIds);
});

/**
 * Refresh snapshots for scopes this connection newly watches. Scopes that
 * were already watched stay current through broker invalidations and the
 * broker's periodic self-heal, so they are not re-read here.
 */
export const syncNewlyWatched = Effect.fn("realtimeActivity.syncNewlyWatched")(function* (
  state: ConnectionState,
  previousTypingScopeKeys: ReadonlySet<string>,
  previousViewingPostIds: ReadonlySet<string>,
) {
  for (const [scopeKey, scope] of state.watchedTypingScopes) {
    if (previousTypingScopeKeys.has(scopeKey)) continue;
    yield* sendTypingIfChanged(state, scope);
  }
  for (const postId of watchedViewingPostIds(state)) {
    if (previousViewingPostIds.has(postId)) continue;
    yield* sendViewingIfChanged(state, postId);
  }
});

/** Drop change-suppression entries for snapshots that are no longer watched. */
export const forgetUnwatchedSnapshots = (
  previousTypingScopes: ReadonlyMap<string, TypingScope>,
  nextTypingScopes: ReadonlyMap<string, TypingScope>,
  previousViewingPostIds: ReadonlySet<string>,
  state: ConnectionState,
) => {
  for (const scopeKey of previousTypingScopes.keys()) {
    if (!nextTypingScopes.has(scopeKey)) state.lastSentTyping.delete(scopeKey);
  }

  const nextWatchedViewing = watchedViewingPostIds(state);
  for (const postId of previousViewingPostIds) {
    if (!nextWatchedViewing.has(postId)) state.lastSentViewing.delete(postId);
  }
};
