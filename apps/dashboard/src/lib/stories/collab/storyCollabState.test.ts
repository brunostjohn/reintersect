import type { StoryViewSnapshot } from "@reintersect/backend/client";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  nextStoryCollabState,
  StoryCollabEvent,
  StoryCollabState,
  storyCollabBlanked,
  storyCollabRoom,
} from "./storyCollabState";

const ROOM_A = "story/s1/v/sig@1";
const ROOM_B = "story/s1/v/sig@2";

const SNAPSHOT_B: StoryViewSnapshot = {
  doc: { type: "doc", content: [] },
  room: ROOM_B,
  token: null,
};

const PENDING: StoryCollabState = StoryCollabState.Pending();

const replay = (...events: ReadonlyArray<StoryCollabEvent>) =>
  Array.reduce(events, PENDING, nextStoryCollabState);

describe("nextStoryCollabState", () => {
  it("joins the snapshot's room and goes live when the provider syncs", () => {
    const state = replay(
      StoryCollabEvent.Snapshot({ room: ROOM_A }),
      StoryCollabEvent.Ticket({ room: ROOM_A }),
      StoryCollabEvent.Synced(),
    );

    expect(state).toEqual(StoryCollabState.Live({ room: ROOM_A }));
  });

  it("asks for a ticket when the snapshot carries no room", () => {
    expect(replay(StoryCollabEvent.Snapshot({ room: null }))).toEqual(
      StoryCollabState.Requesting(),
    );
    expect(
      replay(StoryCollabEvent.Snapshot({ room: null }), StoryCollabEvent.Ticket({ room: ROOM_A })),
    ).toEqual(StoryCollabState.Joining({ room: ROOM_A, retried: false }));
  });

  it("ignores tickets and room messages before the snapshot lands", () => {
    expect(replay(StoryCollabEvent.Ticket({ room: ROOM_A }))).toEqual(StoryCollabState.Pending());
    expect(replay(StoryCollabEvent.Synced())).toEqual(StoryCollabState.Pending());
  });

  it.each([
    ["the reader's access moves", StoryCollabEvent.RoomMessage({ reason: "moved" }), false],
    ["the owner's epoch changes", StoryCollabEvent.RoomMessage({ reason: "epoch" }), false],
    ["a reconnect ticket names another room", StoryCollabEvent.Ticket({ room: ROOM_B }), false],
    ["the room refuses a rebind", StoryCollabEvent.AuthFailed(), true],
  ] as const)("refreshes from a fresh snapshot when %s", (_label, event, retried) => {
    const live = replay(StoryCollabEvent.Snapshot({ room: ROOM_A }), StoryCollabEvent.Synced());

    expect(nextStoryCollabState(live, event)).toEqual(
      StoryCollabState.Refreshing({ room: ROOM_A, retried }),
    );
  });

  it("refreshes a join whose ticket names another room", () => {
    const joining = replay(StoryCollabEvent.Snapshot({ room: ROOM_A }));

    expect(nextStoryCollabState(joining, StoryCollabEvent.Ticket({ room: ROOM_B }))).toEqual(
      StoryCollabState.Refreshing({ room: ROOM_A, retried: false }),
    );
    expect(nextStoryCollabState(joining, StoryCollabEvent.Ticket({ room: ROOM_A }))).toBe(joining);
  });

  it("waits for a fresh snapshot while refreshing, ignoring tickets meanwhile", () => {
    const live = replay(StoryCollabEvent.Snapshot({ room: ROOM_A }), StoryCollabEvent.Synced());

    const refreshing = nextStoryCollabState(
      live,
      StoryCollabEvent.RoomMessage({ reason: "moved" }),
    );

    expect(storyCollabRoom(refreshing)).toBe(ROOM_A);
    expect(
      Array.map(
        [
          StoryCollabEvent.Ticket({ room: ROOM_B }),
          StoryCollabEvent.TicketFailed(),
          StoryCollabEvent.TicketOutdated(),
          StoryCollabEvent.AuthFailed(),
          StoryCollabEvent.Synced(),
          StoryCollabEvent.Snapshot({ room: ROOM_B }),
          StoryCollabEvent.RoomMessage({ reason: "epoch" }),
          StoryCollabEvent.RoomMessage({ reason: "moved" }),
        ],
        (event) => nextStoryCollabState(refreshing, event),
      ),
    ).toEqual(Array.makeBy(8, () => refreshing));
    expect(
      nextStoryCollabState(refreshing, StoryCollabEvent.Refreshed({ snapshot: SNAPSHOT_B })),
    ).toEqual(StoryCollabState.Joining({ room: ROOM_B, retried: false }));
    expect(
      nextStoryCollabState(
        refreshing,
        StoryCollabEvent.Refreshed({ snapshot: { ...SNAPSHOT_B, room: null } }),
      ),
    ).toEqual(StoryCollabState.Requesting());
  });

  it("blanks and reloads the projection when the fresh snapshot can't be read", () => {
    const refreshing = replay(
      StoryCollabEvent.Snapshot({ room: ROOM_A }),
      StoryCollabEvent.RoomMessage({ reason: "moved" }),
    );
    const reloading = nextStoryCollabState(refreshing, StoryCollabEvent.RefreshFailed());

    expect(reloading).toEqual(StoryCollabState.Reloading());
    expect(storyCollabBlanked(reloading)).toBe(true);
    expect(storyCollabRoom(reloading)).toBeNull();
    expect(nextStoryCollabState(reloading, StoryCollabEvent.Snapshot({ room: ROOM_B }))).toEqual(
      StoryCollabState.Joining({ room: ROOM_B, retried: false }),
    );
    expect(
      nextStoryCollabState(refreshing, StoryCollabEvent.RoomMessage({ reason: "revoked" })),
    ).toEqual(StoryCollabState.Revoked());
  });

  it("ignores refresh results outside a refresh", () => {
    const live = replay(StoryCollabEvent.Snapshot({ room: ROOM_A }), StoryCollabEvent.Synced());

    expect(nextStoryCollabState(live, StoryCollabEvent.Refreshed({ snapshot: SNAPSHOT_B }))).toBe(
      live,
    );
    expect(nextStoryCollabState(live, StoryCollabEvent.RefreshFailed())).toBe(live);
  });

  it("leaves the room on revoke and waits for a fresh snapshot", () => {
    const revoked = replay(
      StoryCollabEvent.Snapshot({ room: ROOM_A }),
      StoryCollabEvent.Synced(),
      StoryCollabEvent.RoomMessage({ reason: "revoked" }),
    );

    expect(revoked).toEqual(StoryCollabState.Revoked());
    expect(storyCollabRoom(revoked)).toBeNull();
    expect(nextStoryCollabState(revoked, StoryCollabEvent.Ticket({ room: ROOM_B }))).toBe(revoked);
    expect(nextStoryCollabState(revoked, StoryCollabEvent.TicketFailed())).toBe(revoked);
    expect(nextStoryCollabState(revoked, StoryCollabEvent.Synced())).toBe(revoked);
  });

  it("joins the narrower view when the fresh snapshot still lets the reader in", () => {
    const revoked = replay(
      StoryCollabEvent.Snapshot({ room: ROOM_A }),
      StoryCollabEvent.RoomMessage({ reason: "revoked" }),
    );

    expect(nextStoryCollabState(revoked, StoryCollabEvent.Snapshot({ room: ROOM_B }))).toEqual(
      StoryCollabState.Joining({ room: ROOM_B, retried: false }),
    );
    expect(nextStoryCollabState(revoked, StoryCollabEvent.Snapshot({ room: null }))).toEqual(
      StoryCollabState.Requesting(),
    );
  });

  it("turns unavailable when the fresh ticket refuses the reader", () => {
    const revoked = replay(
      StoryCollabEvent.Snapshot({ room: ROOM_A }),
      StoryCollabEvent.RoomMessage({ reason: "revoked" }),
    );

    expect(nextStoryCollabState(revoked, StoryCollabEvent.TicketMissing())).toEqual(
      StoryCollabState.Unavailable(),
    );
  });

  it("keeps an outdated client static and never asks again", () => {
    const outdated = replay(
      StoryCollabEvent.Snapshot({ room: ROOM_A }),
      StoryCollabEvent.TicketOutdated(),
    );

    expect(outdated).toEqual(StoryCollabState.Outdated());
    expect(nextStoryCollabState(outdated, StoryCollabEvent.Retry())).toBe(outdated);
  });

  it("treats a missing story on the ticket as unavailable", () => {
    expect(
      replay(StoryCollabEvent.Snapshot({ room: ROOM_A }), StoryCollabEvent.TicketMissing()),
    ).toEqual(StoryCollabState.Unavailable());
  });

  it("refreshes once after a refused join, then stays static", () => {
    const joining = replay(StoryCollabEvent.Snapshot({ room: ROOM_A }));
    const retrying = nextStoryCollabState(joining, StoryCollabEvent.AuthFailed());

    expect(retrying).toEqual(StoryCollabState.Refreshing({ room: ROOM_A, retried: true }));

    const rejoining = nextStoryCollabState(
      retrying,
      StoryCollabEvent.Refreshed({ snapshot: { ...SNAPSHOT_B, room: ROOM_A } }),
    );

    expect(rejoining).toEqual(StoryCollabState.Joining({ room: ROOM_A, retried: true }));
    expect(nextStoryCollabState(rejoining, StoryCollabEvent.AuthFailed())).toEqual(
      StoryCollabState.Offline(),
    );
  });

  it("tries again from offline only when asked, through a fresh snapshot", () => {
    const offline = replay(
      StoryCollabEvent.Snapshot({ room: ROOM_A }),
      StoryCollabEvent.TicketFailed(),
    );

    expect(offline).toEqual(StoryCollabState.Offline());
    expect(nextStoryCollabState(offline, StoryCollabEvent.AuthFailed())).toBe(offline);
    expect(nextStoryCollabState(offline, StoryCollabEvent.Ticket({ room: ROOM_B }))).toBe(offline);
    expect(nextStoryCollabState(offline, StoryCollabEvent.Retry())).toEqual(
      StoryCollabState.Refreshing({ room: null, retried: false }),
    );
  });
});
