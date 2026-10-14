import type { ConnectionState, OnlinePresenceView } from "./connections";
import { Effect } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { RealtimeActivityAccessCache } from "#services/realtimeActivityAccessCache";
import { actorFor, advertisesOnline } from "./connections";

export interface PreviousOnlineLease {
  readonly advertised: boolean;
  readonly idle: boolean;
}

const missingFrom = (left: ReadonlySet<string>, right: ReadonlySet<string>) =>
  [...left].filter((memberId) => !right.has(memberId));

const onlineEventFor = (previous: OnlinePresenceView | null, next: OnlinePresenceView) => {
  if (previous === null) {
    return {
      kind: "onlineSnapshot",
      memberIds: [...next.memberIds],
      idleMemberIds: [...next.idleMemberIds],
    } as const;
  }

  const onlineMemberIds = missingFrom(next.memberIds, previous.memberIds);
  const offlineMemberIds = missingFrom(previous.memberIds, next.memberIds);
  const idleMemberIds = missingFrom(next.idleMemberIds, previous.idleMemberIds);
  const activeMemberIds = missingFrom(previous.idleMemberIds, next.idleMemberIds).filter(
    (memberId) => next.memberIds.has(memberId),
  );
  const changed =
    onlineMemberIds.length +
      offlineMemberIds.length +
      idleMemberIds.length +
      activeMemberIds.length >
    0;

  if (!changed) return null;
  return {
    kind: "onlineChanged",
    onlineMemberIds,
    offlineMemberIds,
    idleMemberIds,
    activeMemberIds,
  } as const;
};

export interface OnlinePresenceMembers {
  readonly memberIds: ReadonlyArray<string>;
  readonly idleMemberIds: ReadonlyArray<string>;
}

export const onlinePresenceView = ({
  memberIds,
  idleMemberIds,
}: OnlinePresenceMembers): OnlinePresenceView => ({
  memberIds: new Set(memberIds),
  idleMemberIds: new Set(idleMemberIds),
});

export const offerOnline = (state: ConnectionState, view: OnlinePresenceView) =>
  Effect.sync(() => {
    if (!state.online) return false;

    const event = onlineEventFor(state.lastSentOnline, view);
    if (event === null) return false;

    state.lastSentOnline = view;
    return state.mailbox.unsafeOffer(event);
  });

export const sendOnlineSnapshot = Effect.fn("realtimeActivity.sendOnlineSnapshot")(function* (
  state: ConnectionState,
) {
  const activity = yield* RealtimeActivityService;

  const view = onlinePresenceView(yield* activity.onlinePresence(state.orgId));
  yield* Effect.annotateCurrentSpan({
    onlineMemberCount: view.memberIds.size,
    idleMemberCount: view.idleMemberIds.size,
  });
  yield* offerOnline(state, view);
});

export const resolveOnline = Effect.fn("realtimeActivity.resolveOnline")(function* (
  desiredOnline: boolean,
  state: ConnectionState,
) {
  const access = yield* RealtimeActivityAccessCache;

  if (!desiredOnline) return false;

  const onlineAccess = yield* access.onlineAccess(state);
  if (onlineAccess === "denied") {
    yield* Effect.logDebug("Realtime activity online claim rejected for an inactive member");
    return false;
  }

  state.invisible = onlineAccess === "hidden";
  return true;
});

export const syncOnlinePresence = Effect.fn("realtimeActivity.syncOnlinePresence")(function* (
  previous: PreviousOnlineLease,
  state: ConnectionState,
) {
  const activity = yield* RealtimeActivityService;

  const signal = { actor: actorFor(state), orgId: state.orgId };
  if (!advertisesOnline(state)) {
    if (!previous.advertised) return;
    if (state.online) {
      yield* activity.hideOnline(signal);
      return;
    }
    yield* activity.releaseOnline(signal);
    return;
  }

  if (previous.advertised && previous.idle === state.idle) return;
  yield* activity.pulseOnline({ ...signal, idle: state.idle });
});

export const refreshOnlineLease = Effect.fn("realtimeActivity.refreshOnlineLease")(function* (
  state: ConnectionState,
) {
  const activity = yield* RealtimeActivityService;
  const access = yield* RealtimeActivityAccessCache;

  if (!state.online) return;

  const signal = { actor: actorFor(state), orgId: state.orgId };
  const wasAdvertised = advertisesOnline(state);
  const onlineAccess = yield* access.onlineAccess(state);
  if (onlineAccess === "denied") {
    state.online = false;
    yield* activity.releaseOnline(signal);
    return;
  }

  state.invisible = onlineAccess === "hidden";
  if (!advertisesOnline(state)) {
    if (wasAdvertised) yield* activity.hideOnline(signal);
    return;
  }

  yield* activity.pulseOnline({ ...signal, idle: state.idle, silent: wasAdvertised });
  if (!state.online) yield* activity.releaseOnline(signal);
});

export const refreshMemberPresence = Effect.fn("realtimeActivity.refreshMemberPresence")(function* (
  state: ConnectionState,
) {
  const access = yield* RealtimeActivityAccessCache;

  yield* access.forgetOnlineAccess(state);
  yield* refreshOnlineLease(state);
});
