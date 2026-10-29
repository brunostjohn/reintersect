import type { StoryRoomReason, StoryViewSnapshot } from "@reintersect/backend/client";
import { Data, Match } from "effect";

export type StoryCollabState = Data.TaggedEnum<{
  Pending: Record<never, never>;
  Requesting: Record<never, never>;
  Joining: { readonly room: string; readonly retried: boolean };
  Live: { readonly room: string };
  Refreshing: { readonly room: string | null; readonly retried: boolean };
  Offline: Record<never, never>;
  Outdated: Record<never, never>;
  Revoked: Record<never, never>;
  Reloading: Record<never, never>;
  Unavailable: Record<never, never>;
}>;

export const StoryCollabState = Data.taggedEnum<StoryCollabState>();

export type StoryCollabEvent = Data.TaggedEnum<{
  Snapshot: { readonly room: string | null };
  Ticket: { readonly room: string };
  TicketOutdated: Record<never, never>;
  TicketMissing: Record<never, never>;
  TicketFailed: Record<never, never>;
  Synced: Record<never, never>;
  RoomMessage: { readonly reason: StoryRoomReason };
  AuthFailed: Record<never, never>;
  Retry: Record<never, never>;
  Refreshed: { readonly snapshot: StoryViewSnapshot };
  RefreshFailed: Record<never, never>;
}>;

export const StoryCollabEvent = Data.taggedEnum<StoryCollabEvent>();

const TERMINAL_STATES: ReadonlySet<StoryCollabState["_tag"]> = new Set(["Outdated", "Unavailable"]);

const AWAITING_SNAPSHOT: ReadonlySet<StoryCollabState["_tag"]> = new Set([
  "Pending",
  "Revoked",
  "Reloading",
]);

const PAUSED_TICKET_FAILURES: ReadonlySet<StoryCollabState["_tag"]> = new Set([
  "Revoked",
  "Reloading",
  "Refreshing",
]);

const ticketed = (state: StoryCollabState, room: string) =>
  StoryCollabState.$match(state, {
    Pending: () => state,
    Requesting: () => StoryCollabState.Joining({ room, retried: false }),
    Joining: (joining) =>
      joining.room === room
        ? joining
        : StoryCollabState.Refreshing({ room: joining.room, retried: joining.retried }),
    Live: (live) =>
      live.room === room ? live : StoryCollabState.Refreshing({ room: live.room, retried: false }),
    Refreshing: () => state,
    Offline: () => state,
    Outdated: () => state,
    Revoked: () => state,
    Reloading: () => state,
    Unavailable: () => state,
  });

const refreshes = (state: StoryCollabState) =>
  StoryCollabState.$is("Joining")(state) || StoryCollabState.$is("Live")(state)
    ? StoryCollabState.Refreshing({ room: state.room, retried: false })
    : state;

const roomMessage = (state: StoryCollabState, reason: StoryRoomReason) =>
  Match.value(reason).pipe(
    Match.when("revoked", () => StoryCollabState.Revoked()),
    Match.whenOr("moved", "epoch", () => refreshes(state)),
    Match.exhaustive,
  );

const refused = (state: StoryCollabState) => {
  if (StoryCollabState.$is("Live")(state)) {
    return StoryCollabState.Refreshing({ room: state.room, retried: true });
  }
  if (!StoryCollabState.$is("Joining")(state)) return state;

  return state.retried
    ? StoryCollabState.Offline()
    : StoryCollabState.Refreshing({ room: state.room, retried: true });
};

const refreshed = (state: StoryCollabState, { room }: StoryViewSnapshot) => {
  if (!StoryCollabState.$is("Refreshing")(state)) return state;
  if (room === null) return StoryCollabState.Requesting();

  return StoryCollabState.Joining({ room, retried: state.retried });
};

const step = (state: StoryCollabState, event: StoryCollabEvent) =>
  StoryCollabEvent.$match(event, {
    Snapshot: ({ room }) => {
      if (!AWAITING_SNAPSHOT.has(state._tag)) return state;

      return room === null
        ? StoryCollabState.Requesting()
        : StoryCollabState.Joining({ room, retried: false });
    },
    Ticket: ({ room }) => ticketed(state, room),
    TicketOutdated: () =>
      StoryCollabState.$is("Refreshing")(state) ? state : StoryCollabState.Outdated(),
    TicketMissing: () => StoryCollabState.Unavailable(),
    TicketFailed: () =>
      PAUSED_TICKET_FAILURES.has(state._tag) ? state : StoryCollabState.Offline(),
    Synced: () =>
      StoryCollabState.$is("Joining")(state) ? StoryCollabState.Live({ room: state.room }) : state,
    RoomMessage: ({ reason }) => roomMessage(state, reason),
    AuthFailed: () => refused(state),
    Retry: () =>
      StoryCollabState.$is("Offline")(state)
        ? StoryCollabState.Refreshing({ room: null, retried: false })
        : state,
    Refreshed: ({ snapshot }) => refreshed(state, snapshot),
    RefreshFailed: () =>
      StoryCollabState.$is("Refreshing")(state) ? StoryCollabState.Reloading() : state,
  });

export const nextStoryCollabState = (state: StoryCollabState, event: StoryCollabEvent) =>
  TERMINAL_STATES.has(state._tag) ? state : step(state, event);

export const storyCollabRoom = (state: StoryCollabState) => ("room" in state ? state.room : null);

export const storyCollabBlanked = (state: StoryCollabState) =>
  StoryCollabState.$is("Revoked")(state) || StoryCollabState.$is("Reloading")(state);
