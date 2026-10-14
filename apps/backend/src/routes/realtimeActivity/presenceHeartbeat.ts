import type { ConnectionState } from "./connections";
import { Effect } from "effect";
import { touchMemberActivity } from "#mutations/server/activityPresence";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { actorFor } from "./connections";
import { refreshOnlineLease } from "./online";

interface FocusedLaneOptions<E> {
  readonly state: ConnectionState;
  readonly targetOf: (state: ConnectionState) => string | null;
  readonly pulse: (target: string) => Effect.Effect<void, E>;
  readonly stop: (target: string) => Effect.Effect<void, E>;
}

const refreshFocusedLane = Effect.fn("realtimeActivity.refreshFocusedLane")(function* <E>({
  state,
  targetOf,
  pulse,
  stop,
}: FocusedLaneOptions<E>) {
  const target = state.focused ? targetOf(state) : null;
  if (!target) return;

  yield* pulse(target);
  if (!state.focused || targetOf(state) !== target) yield* stop(target);
});

/**
 * Refresh the connection-scoped Redis presence signals.
 *
 * State can change while a Redis pulse is in flight. Recheck immediately after
 * each pulse and compensate when the connection no longer owns that signal, so
 * an older heartbeat cannot resurrect presence after blur, navigation, or
 * connection cleanup. A failed compensation still falls back to the signal TTL.
 */
export const refreshConnectionPresence = Effect.fn("realtimeActivity.refreshConnectionPresence", {
  root: true,
})(function* (state: ConnectionState) {
  const activity = yield* RealtimeActivityService;
  const actor = actorFor(state);

  if (state.focused) {
    yield* activity.pulseFocused({ actor });
    if (!state.focused) {
      yield* activity.stopFocused({ actor });
    }
  }

  yield* refreshOnlineLease(state).pipe(
    Effect.catchTag("DbError", (cause) =>
      Effect.logWarning("Skipped an online lease refresh: the member check failed", { cause }),
    ),
  );
  yield* touchMemberActivity(state.memberId).pipe(Effect.when(() => state.focused));

  if (state.viewingPostId) {
    yield* activity.pulseViewing({
      postId: state.viewingPostId,
      actor,
      orgId: state.orgId,
      silent: true,
    });
  }

  yield* refreshFocusedLane({
    state,
    targetOf: ({ viewingDmMemberId }) => viewingDmMemberId,
    pulse: (memberId) => activity.pulseMessageViewing({ memberId, actor }),
    stop: (memberId) => activity.stopMessageViewing({ memberId, actor }),
  });
  yield* refreshFocusedLane({
    state,
    targetOf: ({ viewingChatTeamId }) => viewingChatTeamId,
    pulse: (teamId) => activity.pulseCircleChatViewing({ teamId, actor }),
    stop: (teamId) => activity.stopCircleChatViewing({ teamId, actor }),
  });
  yield* refreshFocusedLane({
    state,
    targetOf: ({ viewingAgentConversationId }) => viewingAgentConversationId,
    pulse: (conversationId) => activity.pulseAgentConversationViewing({ conversationId, actor }),
    stop: (conversationId) => activity.stopAgentConversationViewing({ conversationId, actor }),
  });
});
