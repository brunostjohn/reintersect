import type { CircleViewing } from "@reintersect/effect/schema";
import type { ConnectionState } from "./connections";
import { activityScopeKey } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { RealtimeActivityAccessCache } from "#services/realtimeActivityAccessCache";
import { actorFor } from "./connections";

const circleScope = ({ teamId }: CircleViewing) => ({ kind: "circle", teamId }) as const;

export const circleViewingAccessKey = (target: CircleViewing, state: ConnectionState) =>
  activityScopeKey(circleScope(target), state.memberId);

export const resolveViewingCircle = Effect.fn("realtimeActivity.resolveViewingCircle")(function* (
  desired: CircleViewing | null | undefined,
  state: ConnectionState,
) {
  const access = yield* RealtimeActivityAccessCache;

  if (!desired) return null;

  if (yield* access.isTypingScopeAllowed(circleScope(desired), state)) return desired;

  yield* Effect.logDebug("Ignoring inaccessible viewing circle", { teamId: desired.teamId });

  return null;
});

export const focusedChatTeamId = (focused: boolean, viewing: CircleViewing | null | undefined) =>
  focused && viewing?.view === "chat" ? viewing.teamId : null;

interface SyncViewingChatPresenceOptions {
  readonly previousTeamId: string | null;
  readonly nextTeamId: string | null;
  readonly state: ConnectionState;
}

export const syncViewingChatPresence = Effect.fn("realtimeActivity.syncViewingChatPresence")(
  function* ({ previousTeamId, nextTeamId, state }: SyncViewingChatPresenceOptions) {
    const activity = yield* RealtimeActivityService;

    if (previousTeamId && previousTeamId !== nextTeamId) {
      state.viewingChatTeamId = null;
      yield* activity.stopCircleChatViewing({ teamId: previousTeamId, actor: actorFor(state) });
    }

    state.viewingChatTeamId = nextTeamId;
    if (!nextTeamId) return;

    yield* activity.pulseCircleChatViewing({ teamId: nextTeamId, actor: actorFor(state) });
  },
);
