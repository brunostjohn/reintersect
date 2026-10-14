import type { ActivityStreamEvent, TypingScope } from "@reintersect/effect/schema";
import type { ConnectionState } from "./connections";
import { activityScopeKey } from "@reintersect/effect/schema";
import { Duration, Effect, Mailbox, Option, Schedule } from "effect";
import { CurrentOrgAndMember } from "#middleware/index";
import { RealtimeActivityRPC } from "#rpc";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { applyActivityState, authorizeTypingScope } from "./activityState";
import { makeActivityBroker } from "./broker";
import { actorFor, makeConnectionRegistry } from "./connections";
import { logRealtimeActivityHandlerFailure } from "./handlerFailure";
import { refreshConnectionPresence } from "./presenceHeartbeat";

const PRESENCE_REFRESH_INTERVAL = Duration.seconds(15);

export const RealtimeActivityRPCLive = RealtimeActivityRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing RealtimeActivityRPC");

    const activity = yield* RealtimeActivityService;
    const broker = yield* makeActivityBroker;
    const registry = yield* makeConnectionRegistry(broker);

    const sessionInfo = Effect.gen(function* () {
      const { member, org, user } = yield* CurrentOrgAndMember;
      return { memberId: member.id, orgId: org.id, userId: user.id };
    });

    /**
     * Command frame: resolve the session and the listener's state. Commands
     * never create state; before `ListenActivity` is up they no-op and the
     * client re-sends its desired state once the stream is established.
     */
    const withConnection = Effect.fn("realtimeActivity.withConnection")(function* <A, E, R>(
      clientId: number,
      use: (state: ConnectionState) => Effect.Effect<A, E, R>,
    ) {
      const session = yield* sessionInfo;
      const state = registry.get(clientId, session);
      if (Option.isNone(state)) {
        yield* Effect.logDebug("Ignoring realtime activity command without a listener", {
          clientId,
        });
        return;
      }
      yield* use(state.value);
    });

    const pulseTyping = Effect.fn("realtimeActivity.pulseTypingForConnection")(function* (
      scope: TypingScope,
      state: ConnectionState,
    ) {
      const scopeKey = activityScopeKey(scope, state.memberId);
      yield* Effect.annotateCurrentSpan({
        scopeKind: scope.kind,
        wasTypingRefresh: state.activeTyping?.scopeKey === scopeKey,
      });

      if (!(yield* authorizeTypingScope(scope, state))) {
        yield* registry
          .stopActiveTyping(state)
          .pipe(Effect.when(() => state.activeTyping?.scopeKey === scopeKey));
        return;
      }

      // A member can only type in one place at a time: a pulse for a new
      // scope implicitly stops the previous one.
      const isRefresh = state.activeTyping?.scopeKey === scopeKey;
      yield* registry
        .stopActiveTyping(state)
        .pipe(Effect.when(() => state.activeTyping !== null && !isRefresh));

      state.activeTyping = { scopeKey, scope };
      yield* activity.pulseTyping({
        scope,
        actor: actorFor(state),
        orgId: state.orgId,
        silent: isRefresh,
      });
    });

    const stopTyping = Effect.fn("realtimeActivity.stopTypingForConnection")(function* (
      scope: TypingScope,
      state: ConnectionState,
    ) {
      const scopeKey = activityScopeKey(scope, state.memberId);
      yield* Effect.annotateCurrentSpan({ scopeKind: scope.kind });
      if (state.activeTyping?.scopeKey !== scopeKey) return;
      yield* registry.stopActiveTyping(state);
    });

    return {
      ListenActivity: Effect.fn("realtimeActivity.listenActivity")(
        function* (desiredState, { clientId }) {
          const session = yield* sessionInfo;
          const mailbox = yield* Mailbox.make<ActivityStreamEvent>();
          const state = yield* registry.register(clientId, session, mailbox);
          yield* Effect.annotateCurrentSpan({
            desiredObservedPostCount: desiredState.observedPostIds.length,
            desiredTypingScopeCount: desiredState.watchedTypingScopes.length,
            focused: desiredState.focused,
            hasDesiredViewingPost: desiredState.viewingPostId !== null,
            hasDesiredViewingMessage: desiredState.viewingDmMemberId != null,
            hasDesiredViewingAgentConversation: desiredState.viewingAgentConversationId != null,
            hasDesiredViewingCircle: desiredState.viewingCircle != null,
          });

          yield* Effect.addFinalizer(() => registry.cleanupConnection(clientId, state));
          yield* Effect.addFinalizer(() => mailbox.end);

          yield* broker.attach(state);
          yield* applyActivityState(desiredState, state, {
            reindexConnection: broker.reindex,
          });
          yield* mailbox.offer({ kind: "activityReady" });

          yield* refreshConnectionPresence(state).pipe(
            Effect.catchAll((cause) =>
              Effect.logError("Realtime activity presence refresh failed", { cause }),
            ),
            Effect.repeat(Schedule.spaced(PRESENCE_REFRESH_INTERVAL)),
            Effect.forkScoped,
          );

          return mailbox;
        },
        Effect.onError((cause) =>
          logRealtimeActivityHandlerFailure(
            "Failed to handle realtimeActivity.listenActivity",
            cause,
          ),
        ),
      ),

      SetActivityState: Effect.fn("realtimeActivity.setActivityState")(
        function* (desiredState, { clientId }) {
          yield* Effect.annotateCurrentSpan({
            desiredObservedPostCount: desiredState.observedPostIds.length,
            desiredTypingScopeCount: desiredState.watchedTypingScopes.length,
            focused: desiredState.focused,
            hasDesiredViewingPost: desiredState.viewingPostId !== null,
            hasDesiredViewingMessage: desiredState.viewingDmMemberId != null,
            hasDesiredViewingAgentConversation: desiredState.viewingAgentConversationId != null,
            hasDesiredViewingCircle: desiredState.viewingCircle != null,
          });
          yield* withConnection(clientId, (state) =>
            applyActivityState(desiredState, state, { reindexConnection: broker.reindex }),
          );
        },
        Effect.onError((cause) =>
          logRealtimeActivityHandlerFailure(
            "Failed to handle realtimeActivity.setActivityState",
            cause,
          ),
        ),
      ),

      PulseTyping: Effect.fn("realtimeActivity.pulseTyping")(
        function* ({ scope }, { clientId }) {
          yield* withConnection(clientId, (state) => pulseTyping(scope, state));
        },
        Effect.onError((cause) =>
          logRealtimeActivityHandlerFailure("Failed to handle realtimeActivity.pulseTyping", cause),
        ),
      ),

      StopTyping: Effect.fn("realtimeActivity.stopTyping")(
        function* ({ scope }, { clientId }) {
          yield* withConnection(clientId, (state) => stopTyping(scope, state));
        },
        Effect.onError((cause) =>
          logRealtimeActivityHandlerFailure("Failed to handle realtimeActivity.stopTyping", cause),
        ),
      ),
    };
  }),
);
