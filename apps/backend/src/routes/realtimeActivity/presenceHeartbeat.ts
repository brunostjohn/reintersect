import type { ConnectionState } from "./connections";
import { Effect } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { actorFor } from "./connections";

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

  if (state.viewingPostId) {
    yield* activity.pulseViewing({
      postId: state.viewingPostId,
      actor,
      orgId: state.orgId,
      silent: true,
    });
  }

  const viewingDmMemberId = state.focused ? state.viewingDmMemberId : null;
  if (viewingDmMemberId) {
    yield* activity.pulseMessageViewing({
      memberId: viewingDmMemberId,
      actor,
    });
    if (!state.focused || state.viewingDmMemberId !== viewingDmMemberId) {
      yield* activity.stopMessageViewing({
        memberId: viewingDmMemberId,
        actor,
      });
    }
  }

  const viewingAgentConversationId = state.focused ? state.viewingAgentConversationId : null;
  if (!viewingAgentConversationId) return;

  yield* activity.pulseAgentConversationViewing({
    conversationId: viewingAgentConversationId,
    actor,
  });
  if (!state.focused || state.viewingAgentConversationId !== viewingAgentConversationId) {
    yield* activity.stopAgentConversationViewing({
      conversationId: viewingAgentConversationId,
      actor,
    });
  }
});
