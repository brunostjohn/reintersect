import type { RealtimeActivityAccessCache } from "#services/realtimeActivityAccessCache";
import type { OrgBroker, TypingWatcher, ViewingWatcher } from "./brokerIndex";
import type { ConnectionState } from "./connections";
import {
  ActivityInvalidationSchema,
  isMemberStatusScopeKey,
  ONLINE_SCOPE_KEY,
  orgActivityChannel,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Exit, Option, Schedule, Schema, Scope, Stream } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import {
  reindexConnection,
  removeConnectionIndexes,
  typingWatchersFor,
  viewingWatchersFor,
} from "./brokerIndex";
import {
  HOT_SCOPE_WATCHERS_WARNING,
  indexedWatcherCount,
  maxWatchersPerScope,
  SLOW_FLUSH_WARNING,
  SLOW_SELF_HEAL_WARNING,
  scopeKind,
} from "./brokerObservability";
import { offerOnline, onlinePresenceView, refreshMemberPresence } from "./online";
import { offerTypingSnapshot, offerViewingSnapshot } from "./snapshots";

/** Coalescing window: invalidation bursts for one scope produce one refresh. */
const FLUSH_INTERVAL = Duration.millis(100);
/** Drift repair only (missed invalidations, TTL expiry); jittered per org. */
const SELF_HEAL_INTERVAL = Duration.seconds(15);
/** Redis reads are independent per scope, but must not overwhelm the shared connection. */
const REFRESH_CONCURRENCY = 16;

const decodeInvalidation = Schema.decode(Schema.parseJson(ActivityInvalidationSchema));

export type ActivityBroker = Effect.Effect.Success<typeof makeActivityBroker>;

/**
 * Process-local fanout for realtime activity invalidations.
 *
 * Holds at most one Redis subscription per org per backend process (instead of
 * one per WebSocket). Invalidations are coalesced by scope key, the snapshot
 * for a scope is read from Redis once per flush, and the result is fanned out
 * only to connections watching that scope, adjusted per receiver.
 */
export const makeActivityBroker = Effect.gen(function* () {
  const redis = yield* RedisClientService;
  const activity = yield* RealtimeActivityService;

  const orgs = new Map<string, OrgBroker>();
  const lock = yield* Effect.makeSemaphore(1);

  const refreshTypingWatchers = Effect.fn("realtimeActivity.broker.refreshTypingWatchers")(
    function* (typingWatchers: readonly TypingWatcher[], scopeKey: string) {
      const [typingHead] = typingWatchers;
      if (!typingHead) return 0;

      const rawMemberIds = yield* activity.typingMembers(
        typingHead.scope,
        typingHead.state.memberId,
      );

      let offeredSnapshotCount = 0;
      yield* Effect.annotateCurrentSpan({ typingRawMemberCount: rawMemberIds.length });
      for (const { state, scope } of typingWatchers) {
        if (yield* offerTypingSnapshot(state, scope, scopeKey, rawMemberIds)) {
          offeredSnapshotCount += 1;
        }
      }
      return offeredSnapshotCount;
    },
  );

  const refreshViewingWatchers = Effect.fn("realtimeActivity.broker.refreshViewingWatchers")(
    function* (viewingWatchers: readonly ViewingWatcher[]) {
      const [viewingHead] = viewingWatchers;
      if (!viewingHead) return 0;

      let offeredSnapshotCount = 0;
      const rawMemberIds = yield* activity.viewingMembers(viewingHead.postId);
      yield* Effect.annotateCurrentSpan({ viewingRawMemberCount: rawMemberIds.length });
      for (const { state, postId } of viewingWatchers) {
        if (yield* offerViewingSnapshot(state, postId, rawMemberIds)) {
          offeredSnapshotCount += 1;
        }
      }
      return offeredSnapshotCount;
    },
  );

  const refreshOnlineWatchers = Effect.fn("realtimeActivity.broker.refreshOnlineWatchers")(
    function* (org: OrgBroker, watchers: ReadonlySet<ConnectionState>) {
      if (watchers.size === 0) return;

      const view = onlinePresenceView(yield* activity.onlinePresence(org.orgId));
      const offered = yield* Effect.forEach(watchers, (state) => offerOnline(state, view));
      yield* Effect.annotateCurrentSpan({
        idleMemberCount: view.idleMemberIds.size,
        offeredOnlineCount: offered.filter(Boolean).length,
        onlineMemberCount: view.memberIds.size,
        onlineWatcherCount: watchers.size,
      });
    },
  );

  const refreshMemberStatusWatchers = Effect.fn(
    "realtimeActivity.broker.refreshMemberStatusWatchers",
  )(function* (watchers: ReadonlySet<ConnectionState>) {
    yield* Effect.annotateCurrentSpan({ memberStatusWatcherCount: watchers.size });
    yield* Effect.forEach(
      watchers,
      (state) =>
        refreshMemberPresence(state).pipe(
          Effect.catchTag("DbError", (cause) =>
            Effect.logWarning("Skipped a member status refresh: the member check failed", {
              cause,
            }),
          ),
        ),
      { discard: true },
    );
  });

  /** Read a scope's members once and fan out per-receiver snapshots. */
  const refreshScope = Effect.fn("realtimeActivity.broker.refreshScope")(function* (
    org: OrgBroker,
    scopeKey: string,
  ) {
    const connections = org.connectionsByScopeKey.get(scopeKey) ?? new Set<ConnectionState>();
    if (scopeKey === ONLINE_SCOPE_KEY) return yield* refreshOnlineWatchers(org, connections);
    if (isMemberStatusScopeKey(scopeKey)) return yield* refreshMemberStatusWatchers(connections);

    const typingWatchers = typingWatchersFor(connections, scopeKey);
    const viewingWatchers = viewingWatchersFor(connections, scopeKey);
    yield* Effect.annotateCurrentSpan({
      brokerConnectionCount: org.connections.size,
      indexedWatcherCount: connections.size,
      scopeKind: scopeKind(scopeKey),
      typingWatcherCount: typingWatchers.length,
      viewingWatcherCount: viewingWatchers.length,
    });

    yield* Effect.logWarning("Realtime activity hot scope fanout", {
      scopeKey,
      scopeKind: scopeKind(scopeKey),
      watcherCount: connections.size,
    }).pipe(Effect.when(() => connections.size >= HOT_SCOPE_WATCHERS_WARNING));

    const typingSnapshotCount = yield* refreshTypingWatchers(typingWatchers, scopeKey);
    const viewingSnapshotCount = yield* refreshViewingWatchers(viewingWatchers);

    yield* Effect.annotateCurrentSpan({
      offeredSnapshotCount: typingSnapshotCount + viewingSnapshotCount,
      offeredTypingSnapshotCount: typingSnapshotCount,
      offeredViewingSnapshotCount: viewingSnapshotCount,
    });
  });

  const flushPending = Effect.fn("realtimeActivity.broker.flushPending", { root: true })(
    function* (org: OrgBroker) {
      if (org.pendingScopeKeys.size === 0) return;
      const batch = [...org.pendingScopeKeys];
      org.pendingScopeKeys.clear();
      yield* Effect.annotateCurrentSpan({
        brokerConnectionCount: org.connections.size,
        indexedScopeCount: org.connectionsByScopeKey.size,
        invalidationScopeCount: batch.length,
        maxWatchersPerScope: maxWatchersPerScope(org),
      });

      const [duration] = yield* Effect.timed(
        Effect.forEach(batch, (scopeKey) => refreshScope(org, scopeKey), {
          concurrency: REFRESH_CONCURRENCY,
        }),
      );

      yield* Effect.logWarning("Realtime activity invalidation flush slow", {
        connectionCount: org.connections.size,
        durationMs: Duration.toMillis(duration),
        invalidationScopeCount: batch.length,
        maxWatchersPerScope: maxWatchersPerScope(org),
        orgId: org.orgId,
      }).pipe(Effect.when(() => Duration.greaterThanOrEqualTo(duration, SLOW_FLUSH_WARNING)));
    },
    Effect.catchAll((cause) =>
      Effect.logError("Realtime activity invalidation flush failed", { cause }),
    ),
  );

  /** Schedule one coalesced flush only when an invalidation has arrived. */
  const scheduleFlush = (
    org: OrgBroker,
  ): Effect.Effect<void, never, RealtimeActivityAccessCache | RealtimeActivityService> =>
    Effect.suspend(() => {
      if (org.flushScheduled) return Effect.void;
      org.flushScheduled = true;

      return Effect.sleep(FLUSH_INTERVAL).pipe(
        Effect.zipRight(flushPending(org)),
        Effect.onExit((exit) =>
          Effect.sync(() => {
            org.flushScheduled = false;
          }).pipe(
            Effect.zipRight(
              Effect.suspend(() =>
                !Exit.isInterrupted(exit) && org.pendingScopeKeys.size > 0
                  ? scheduleFlush(org)
                  : Effect.void,
              ),
            ),
          ),
        ),
        Effect.forkIn(org.scope),
        Effect.asVoid,
      );
    });

  /** Refresh every scope watched by at least one connection, once per scope. */
  const selfHealOrg = Effect.fn("realtimeActivity.broker.selfHealOrg", { root: true })(
    function* (org: OrgBroker) {
      const scopeKeys = [...org.connectionsByScopeKey.keys()].filter(
        (scopeKey) => !isMemberStatusScopeKey(scopeKey),
      );
      yield* Effect.annotateCurrentSpan({
        brokerConnectionCount: org.connections.size,
        indexedScopeCount: org.connectionsByScopeKey.size,
        indexedWatcherCount: indexedWatcherCount(org),
        maxWatchersPerScope: maxWatchersPerScope(org),
      });

      const [duration] = yield* Effect.timed(
        Effect.forEach(scopeKeys, (scopeKey) => refreshScope(org, scopeKey), {
          concurrency: REFRESH_CONCURRENCY,
        }),
      );

      yield* Effect.logWarning("Realtime activity self-heal slow", {
        connectionCount: org.connections.size,
        durationMs: Duration.toMillis(duration),
        indexedScopeCount: org.connectionsByScopeKey.size,
        maxWatchersPerScope: maxWatchersPerScope(org),
        orgId: org.orgId,
      }).pipe(Effect.when(() => Duration.greaterThanOrEqualTo(duration, SLOW_SELF_HEAL_WARNING)));
    },
    Effect.catchAll((cause) => Effect.logError("Realtime activity self-heal failed", { cause })),
  );

  const handleInvalidation = Effect.fn("realtimeActivity.broker.handleInvalidation", {
    root: true,
  })(function* (org: OrgBroker, payload: string) {
    const invalidation = yield* decodeInvalidation(payload).pipe(Effect.option);
    if (Option.isNone(invalidation)) {
      yield* Effect.logDebug("Ignoring malformed activity invalidation", { payload });
      return;
    }
    org.pendingScopeKeys.add(invalidation.value.scopeKey);
    yield* scheduleFlush(org);
  });

  const startOrgBrokerResources = Effect.fn("realtimeActivity.broker.startOrgBrokerResources")(
    function* (org: OrgBroker) {
      yield* Effect.logInfo("Realtime activity org broker started", { orgId: org.orgId });
      const { subscribe } = yield* redis.subscribe(orgActivityChannel(org.orgId));
      const stream = yield* subscribe.pipe(Scope.extend(org.scope));

      yield* stream.pipe(
        Stream.runForEach((payload) => handleInvalidation(org, payload)),
        Effect.catchTag("RedisError", () =>
          Effect.logError("Realtime activity invalidation stream failed", {
            operation: "realtime-activity-invalidation",
            orgId: org.orgId,
            status: "failed",
          }),
        ),
        Effect.forkIn(org.scope),
      );

      yield* selfHealOrg(org).pipe(
        Effect.repeat(Schedule.spaced(SELF_HEAL_INTERVAL).pipe(Schedule.jittered)),
        Effect.forkIn(org.scope),
      );
    },
  );

  const startOrgBroker = Effect.fn("realtimeActivity.broker.startOrgBroker")(function* (
    orgId: string,
  ) {
    const scope = yield* Scope.make();
    const org: OrgBroker = {
      orgId,
      scope,
      connections: new Set(),
      connectionsByScopeKey: new Map(),
      flushScheduled: false,
      scopeKeysByConnection: new Map(),
      pendingScopeKeys: new Set(),
    };

    yield* startOrgBrokerResources(org).pipe(Effect.onError(() => Scope.close(scope, Exit.void)));

    return org;
  });

  const attachLocked = Effect.fn("realtimeActivity.broker.attachLocked")(function* (
    state: ConnectionState,
  ) {
    let org = orgs.get(state.orgId);
    if (!org) {
      org = yield* startOrgBroker(state.orgId);
      orgs.set(state.orgId, org);
    }
    org.connections.add(state);
    reindexConnection(org, state);
    yield* Effect.annotateCurrentSpan({
      brokerConnectionCount: org.connections.size,
      indexedScopeCount: org.connectionsByScopeKey.size,
      indexedWatcherCount: indexedWatcherCount(org),
      orgId: org.orgId,
    });
  });

  const attach = Effect.fn("realtimeActivity.broker.attach")(function* (state: ConnectionState) {
    yield* lock.withPermits(1)(attachLocked(state));
  });

  const reindexLocked = Effect.fn("realtimeActivity.broker.reindexLocked")(function* (
    state: ConnectionState,
  ) {
    const org = orgs.get(state.orgId);
    if (!org) return;
    if (!org.connections.has(state)) return;
    reindexConnection(org, state);
    yield* Effect.annotateCurrentSpan({
      brokerConnectionCount: org.connections.size,
      indexedScopeCount: org.connectionsByScopeKey.size,
      indexedWatcherCount: indexedWatcherCount(org),
      orgId: org.orgId,
    });
  });

  const reindex = Effect.fn("realtimeActivity.broker.reindex")(function* (state: ConnectionState) {
    yield* lock.withPermits(1)(reindexLocked(state));
  });

  const detachLocked = Effect.fn("realtimeActivity.broker.detachLocked")(function* (
    state: ConnectionState,
  ) {
    const org = orgs.get(state.orgId);
    if (!org) return;
    removeConnectionIndexes(org, state);
    org.connections.delete(state);
    yield* Effect.annotateCurrentSpan({
      brokerConnectionCount: org.connections.size,
      indexedScopeCount: org.connectionsByScopeKey.size,
      indexedWatcherCount: indexedWatcherCount(org),
      orgId: org.orgId,
    });
    if (org.connections.size > 0) return;
    orgs.delete(state.orgId);
    yield* Scope.close(org.scope, Exit.void);
    yield* Effect.logInfo("Realtime activity org broker stopped", { orgId: state.orgId });
  });

  const detach = Effect.fn("realtimeActivity.broker.detach")(function* (state: ConnectionState) {
    yield* lock.withPermits(1)(detachLocked(state));
  });

  return { attach, detach, reindex } as const;
});
