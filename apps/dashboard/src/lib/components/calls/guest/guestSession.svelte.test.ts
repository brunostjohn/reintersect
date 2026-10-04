import type { GuestCallApi, GuestCallState } from "$lib/components/calls/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUEST_POLL_MS, GUEST_SLOW_POLL_MS, GuestSession } from "./guestSession.svelte";

const PRIYA = { name: "Priya", email: "priya@northwind.test" };
const GRACE = {
  identity: "member:grace",
  name: "Grace Hopper",
  kind: "member",
  image: null,
  imageTransformedAt: null,
} as const;
const lobby: GuestCallState = {
  status: "lobby",
  scheduledFor: null,
  presentCount: 0,
  present: [],
};
const joinable: GuestCallState = {
  status: "joinable",
  scheduledFor: null,
  presentCount: 1,
  present: [GRACE],
};
const ROOM = { url: "wss://call", token: "room-token", identity: "guest:p1" };

const memoryStorage = () => {
  const values = new Map<string, string>();

  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
};

const createApi = (states: GuestCallState[]) => {
  const queue = [...states];

  return {
    enter: vi.fn(async () => ({ credential: "cred-1", participantId: "p1" })),
    state: vi.fn(async () => queue.shift() ?? lobby),
    join: vi.fn<GuestCallApi["join"]>(async () => ROOM),
  } satisfies GuestCallApi;
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GuestSession", () => {
  it("enters, stores the credential and polls the lobby every three seconds", async () => {
    const api = createApi([lobby, lobby, joinable]);
    const storage = memoryStorage();
    const session = new GuestSession({ api, shareToken: "share", storage, now: () => Date.now() });

    await session.enter(PRIYA);

    expect(api.enter).toHaveBeenCalledWith(PRIYA);
    expect(storage.values.get("reintersect.call.guest.share")).toContain("cred-1");
    expect(session.status).toBe("lobby");

    await vi.advanceTimersByTimeAsync(GUEST_POLL_MS);
    expect(api.state).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(GUEST_POLL_MS);
    expect(api.join).toHaveBeenCalledWith("cred-1");
    expect(session.status).toBe("ready");
    expect(session.credentials).toEqual(ROOM);
    expect(session.present).toEqual([GRACE]);

    session.destroy();
  });

  it("slows polling to ten seconds after two minutes of waiting", async () => {
    const api = createApi([]);
    const session = new GuestSession({
      api,
      shareToken: "share",
      storage: null,
      now: () => Date.now(),
    });

    await session.enter(PRIYA);
    await vi.advanceTimersByTimeAsync(2 * 60_000 + GUEST_POLL_MS);
    const calls = api.state.mock.calls.length;

    await vi.advanceTimersByTimeAsync(GUEST_POLL_MS);
    expect(api.state.mock.calls.length).toBe(calls);

    await vi.advanceTimersByTimeAsync(GUEST_SLOW_POLL_MS - GUEST_POLL_MS);
    expect(api.state.mock.calls.length).toBe(calls + 1);
    expect(session.waitedSeconds).toBeGreaterThanOrEqual(120);

    session.destroy();
  });

  it("retries a lobby join answer once, then waits again", async () => {
    const api = createApi([joinable]);
    api.join.mockResolvedValue({ lobby: true });
    const session = new GuestSession({ api, shareToken: "share", storage: null });

    await session.enter(PRIYA);

    expect(api.join).toHaveBeenCalledTimes(2);
    expect(session.status).toBe("lobby");

    session.destroy();
  });

  it("stops at ended without polling again when the join is refused as a dead link", async () => {
    const api = createApi([joinable]);
    api.join.mockRejectedValue({ failure: { kind: "linkInvalid", reason: "ended" } });
    const session = new GuestSession({ api, shareToken: "share", storage: null });

    await session.enter(PRIYA);

    expect(session.status).toBe("ended");
    expect(session.error).toBeNull();

    await vi.advanceTimersByTimeAsync(GUEST_SLOW_POLL_MS * 3);

    expect(api.state).toHaveBeenCalledTimes(1);
    expect(api.join).toHaveBeenCalledTimes(1);

    session.destroy();
  });

  it("resumes from a stored credential without asking for a name", async () => {
    const api = createApi([
      { status: "scheduled", scheduledFor: 42, presentCount: 0, present: [] },
    ]);
    const storage = memoryStorage();

    storage.setItem(
      "reintersect.call.guest.share",
      JSON.stringify({ credential: "stored", participantId: "p9" }),
    );
    const session = new GuestSession({ api, shareToken: "share", storage });
    await vi.advanceTimersByTimeAsync(0);

    expect(api.enter).not.toHaveBeenCalled();
    expect(api.state).toHaveBeenCalledWith("stored");
    expect(session.status).toBe("scheduled");
    expect(session.scheduledFor).toBe(42);

    session.destroy();
  });

  it("forgets a rejected credential and returns to entry", async () => {
    const storage = memoryStorage();
    const api = createApi([]);
    api.state = vi.fn(() =>
      Promise.reject({ failure: { kind: "unauthorized", reason: "expired" } }),
    );
    storage.setItem(
      "reintersect.call.guest.tok",
      JSON.stringify({ credential: "stale", participantId: "p0" }),
    );

    const session = new GuestSession({ api, shareToken: "tok", storage });
    await vi.advanceTimersByTimeAsync(0);

    expect(session.status).toBe("entry");
    expect(session.error).toBeNull();
    expect(storage.values.has("reintersect.call.guest.tok")).toBe(false);
    expect(api.state).toHaveBeenCalledTimes(1);

    session.destroy();
  });

  it("returns to entry when entering fails and stops polling after destroy", async () => {
    const api = createApi([]);
    api.enter.mockRejectedValueOnce(new Error("nope"));
    const session = new GuestSession({ api, shareToken: "share", storage: null });

    await session.enter(PRIYA);
    expect(session.status).toBe("entry");
    expect(session.error).toBe("enter");

    await session.enter(PRIYA);
    session.destroy();
    await vi.advanceTimersByTimeAsync(GUEST_SLOW_POLL_MS * 3);

    expect(api.state).toHaveBeenCalledTimes(1);
  });

  it("keeps the reason an entry was refused", async () => {
    const api = createApi([]);
    api.enter.mockRejectedValueOnce({ failure: { kind: "notJoinable", reason: "guestsFull" } });
    const session = new GuestSession({ api, shareToken: "share", storage: null });

    await session.enter(PRIYA);

    expect(session.error).toBe("enter");
    expect(session.enterFailure).toEqual({ kind: "notJoinable", reason: "guestsFull" });

    session.destroy();
  });

  it("reads the room again straight away when resumed after a failed join", async () => {
    const api = createApi([
      joinable,
      { status: "ended", scheduledFor: null, presentCount: 0, present: [] },
    ]);
    const session = new GuestSession({ api, shareToken: "share", storage: null });

    await session.enter(PRIYA);
    expect(session.status).toBe("ready");

    session.resume();
    expect(session.status).toBe("joining");
    expect(session.credentials).toBeNull();

    await vi.advanceTimersByTimeAsync(0);
    expect(session.status).toBe("ended");

    session.destroy();
  });

  it("fetches a fresh pass when resumed while the room is still open", async () => {
    const api = createApi([joinable, joinable]);
    const session = new GuestSession({ api, shareToken: "share", storage: null });

    await session.enter(PRIYA);
    session.resume();
    await vi.advanceTimersByTimeAsync(0);

    expect(session.status).toBe("ready");
    expect(session.credentials).toEqual(ROOM);
    expect(api.join).toHaveBeenCalledTimes(2);

    session.destroy();
  });

  it("forgets the credential and goes back to entry on reset", async () => {
    const storage = memoryStorage();
    const api = createApi([joinable]);
    const session = new GuestSession({ api, shareToken: "share", storage });

    await session.enter(PRIYA);
    session.reset();

    expect(session.status).toBe("entry");
    expect(storage.values.has("reintersect.call.guest.share")).toBe(false);

    session.destroy();
  });
});
