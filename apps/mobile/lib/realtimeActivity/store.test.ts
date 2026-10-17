/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type {
  ActivitySnapshot,
  ActivityState,
  TypingScope,
} from "@reintersect/effect/schema/realtimeActivity";
import type { AppStateStatus } from "react-native";
import { Effect } from "effect";
import { AppState } from "react-native";
import { RealtimeActivityStore } from "./store";

interface MockConnectionOptions {
  readonly getDesiredState: () => ActivityState;
  readonly hasDesiredState: () => boolean;
  readonly onListenerReady: () => void;
  readonly onSnapshot: (snapshot: ActivitySnapshot) => void;
  readonly onStreamClosed: () => void;
}

const mockConnection = {
  disconnect: jest.fn(),
  dispose: jest.fn(),
  ensureConnected: jest.fn(),
  options: null as MockConnectionOptions | null,
  runRpc: jest.fn(),
};

jest.mock("./connection", () => ({
  RealtimeActivityConnection: class RealtimeActivityConnectionMock {
    constructor(options: MockConnectionOptions) {
      mockConnection.options = options;
    }

    disconnect() {
      mockConnection.disconnect();
    }

    dispose() {
      mockConnection.dispose();
    }

    ensureConnected() {
      mockConnection.ensureConnected();
    }

    runRpc(effect: unknown) {
      return mockConnection.runRpc(effect);
    }
  },
}));

const SELF_MEMBER_ID = "member-self";
const postScope: TypingScope = { kind: "post", postId: "post-1" };

interface ClientCall {
  readonly method: string;
  readonly payload: unknown;
}

const clientCalls = (): ClientCall[] =>
  mockConnection.runRpc.mock.calls.flatMap(([send]) => {
    const calls: ClientCall[] = [];
    const client = new Proxy(
      {},
      {
        get: (_target, method: string) => (payload: unknown) =>
          Effect.sync(() => {
            calls.push({ method, payload });
          }),
      },
    );
    Effect.runSync(
      (send as (client: unknown) => Effect.Effect<unknown, unknown>)(client) as Effect.Effect<
        unknown,
        never
      >,
    );
    return calls;
  });

const callsFor = (method: string) => clientCalls().filter((call) => call.method === method);

const appStateHandler = (): ((state: AppStateStatus) => void) => {
  const call = (AppState.addEventListener as jest.Mock).mock.calls[0] as
    | [string, (state: AppStateStatus) => void]
    | undefined;
  if (!call) throw new Error("Expected an AppState change subscription");
  return call[1];
};

beforeEach(() => {
  jest.useFakeTimers();
  (AppState as { currentState: AppStateStatus }).currentState = "active";
  mockConnection.options = null;
  mockConnection.runRpc.mockReturnValue(false);
});

afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("RealtimeActivityStore typing pulses", () => {
  it("flushes a cold-connection typing pulse when the listener becomes ready", () => {
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });

    store.pulseTyping(postScope);

    expect(mockConnection.ensureConnected).toHaveBeenCalled();
    expect(mockConnection.runRpc).toHaveBeenCalledTimes(1);

    mockConnection.runRpc.mockReturnValue(true);
    mockConnection.options?.onListenerReady();

    expect(callsFor("PulseTyping")).toEqual([
      { method: "PulseTyping", payload: { scope: postScope } },
      { method: "PulseTyping", payload: { scope: postScope } },
    ]);

    store.dispose();
  });

  it("throttles pulses to one refresh interval and stops after idle", () => {
    mockConnection.runRpc.mockReturnValue(true);
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });

    store.pulseTyping(postScope);
    jest.advanceTimersByTime(1000);
    store.pulseTyping(postScope);
    expect(callsFor("PulseTyping")).toHaveLength(1);

    jest.advanceTimersByTime(1000);
    store.pulseTyping(postScope);
    expect(callsFor("PulseTyping")).toHaveLength(2);

    jest.advanceTimersByTime(3000);
    expect(callsFor("StopTyping")).toEqual([
      { method: "StopTyping", payload: { scope: postScope } },
    ]);

    store.dispose();
  });
});

describe("RealtimeActivityStore snapshots", () => {
  it("filters self and keeps an emptied indicator visible for the minimum display time", () => {
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });
    const unregister = store.registerTypingScope(postScope);

    mockConnection.options?.onSnapshot({
      kind: "typingSnapshot",
      memberIds: [SELF_MEMBER_ID, "member-2"],
      scope: postScope,
    });
    expect(store.getTypers(postScope)).toEqual(["member-2"]);

    jest.advanceTimersByTime(400);
    mockConnection.options?.onSnapshot({
      kind: "typingSnapshot",
      memberIds: [],
      scope: postScope,
    });
    expect(store.getTypers(postScope)).toEqual(["member-2"]);

    jest.advanceTimersByTime(600);
    expect(store.getTypers(postScope)).toEqual([]);

    unregister();
    store.dispose();
  });

  it("ignores typing snapshots for unwatched scopes", () => {
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });

    mockConnection.options?.onSnapshot({
      kind: "typingSnapshot",
      memberIds: ["member-2"],
      scope: postScope,
    });
    expect(store.getTypers(postScope)).toEqual([]);

    store.dispose();
  });
});

describe("RealtimeActivityStore connection lifecycle", () => {
  it("sends the registered interests as activity state", () => {
    mockConnection.runRpc.mockReturnValue(true);
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });

    const unregisterObserved = store.registerObservedPost("post-1");
    const unregisterViewing = store.registerViewingPost("post-1");
    const unregisterTyping = store.registerTypingScope(postScope);
    jest.advanceTimersByTime(0);

    const [state] = callsFor("SetActivityState")
      .map((call) => call.payload as ActivityState)
      .slice(-1);
    expect(state).toEqual({
      focused: true,
      idle: false,
      observedPostIds: ["post-1"],
      online: true,
      viewingAgentConversationId: null,
      viewingCircle: null,
      viewingDmMemberId: null,
      viewingPostId: "post-1",
      watchedTypingScopes: [postScope],
    });

    unregisterObserved();
    unregisterViewing();
    unregisterTyping();
    store.dispose();
  });

  it("disconnects ten seconds after the last interest is released in the background", () => {
    (AppState as { currentState: AppStateStatus }).currentState = "background";
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });

    const unregister = store.registerObservedPost("post-1");
    unregister();

    jest.advanceTimersByTime(9999);
    expect(mockConnection.disconnect).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(mockConnection.disconnect).toHaveBeenCalledTimes(1);

    store.dispose();
  });

  it("closes the socket on background and reconnects on foreground with interest", () => {
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });
    const unregister = store.registerTypingScope(postScope);
    mockConnection.options?.onSnapshot({
      kind: "typingSnapshot",
      memberIds: ["member-2"],
      scope: postScope,
    });
    const handler = appStateHandler();

    handler("background");
    expect(mockConnection.disconnect).toHaveBeenCalledTimes(1);
    expect(store.getTypers(postScope)).toEqual([]);

    mockConnection.ensureConnected.mockClear();
    handler("active");
    expect(mockConnection.ensureConnected).toHaveBeenCalledTimes(1);

    unregister();
    store.dispose();
  });
});

const TEN_MINUTES = 10 * 60_000;
const circle = { teamId: "team-1", view: "chat" } as const;

const lastActivityState = () => {
  const [state] = callsFor("SetActivityState")
    .map((call) => call.payload as ActivityState)
    .slice(-1);
  return state;
};

describe("RealtimeActivityStore presence", () => {
  it("advertises online and stays connected while foregrounded with nothing registered", () => {
    mockConnection.runRpc.mockReturnValue(true);
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });

    jest.advanceTimersByTime(0);
    expect(mockConnection.ensureConnected).toHaveBeenCalled();
    expect(lastActivityState()).toMatchObject({ focused: true, idle: false, online: true });

    jest.advanceTimersByTime(60_000);
    expect(mockConnection.disconnect).not.toHaveBeenCalled();

    store.dispose();
  });

  it("routes online events into the presence sets", () => {
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });
    const listener = jest.fn();
    const unsubscribe = store.presence.subscribe(listener);

    mockConnection.options?.onSnapshot({
      kind: "onlineSnapshot",
      memberIds: ["member-2", "member-3"],
      idleMemberIds: ["member-3"],
    });
    expect(store.presence.isOnline("member-2")).toBe(true);
    expect(store.presence.isIdle("member-2")).toBe(false);
    expect(store.presence.isIdle("member-3")).toBe(true);

    mockConnection.options?.onSnapshot({
      kind: "onlineChanged",
      onlineMemberIds: ["member-4"],
      offlineMemberIds: ["member-2"],
      activeMemberIds: ["member-3"],
    });
    expect(store.presence.isOnline("member-2")).toBe(false);
    expect(store.presence.isIdle("member-3")).toBe(false);
    expect(store.presence.isOnline("member-4")).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    store.dispose();
  });

  it("goes offline in the background and forgets who was online", () => {
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });
    mockConnection.options?.onSnapshot({ kind: "onlineSnapshot", memberIds: ["member-2"] });
    const handler = appStateHandler();

    handler("background");
    expect(store.presence.online).toBe(false);
    expect(store.presence.isOnline("member-2")).toBe(false);
    expect(mockConnection.disconnect).toHaveBeenCalledTimes(1);

    mockConnection.options?.onSnapshot({ kind: "onlineSnapshot", memberIds: ["member-2"] });
    expect(store.presence.isOnline("member-2")).toBe(false);

    handler("active");
    expect(store.presence.online).toBe(true);

    store.dispose();
  });

  it("reports idle after ten minutes without a touch and active again on the next one", () => {
    mockConnection.runRpc.mockReturnValue(true);
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });

    jest.advanceTimersByTime(TEN_MINUTES / 2);
    store.markActivity();
    jest.advanceTimersByTime(TEN_MINUTES / 2);
    expect(store.presence.idle).toBe(false);

    jest.advanceTimersByTime(TEN_MINUTES / 2);
    expect(store.presence.idle).toBe(true);
    expect(lastActivityState()).toMatchObject({ idle: true, online: true });

    store.markActivity();
    jest.advanceTimersByTime(0);
    expect(store.presence.idle).toBe(false);
    expect(lastActivityState()).toMatchObject({ idle: false, online: true });

    store.dispose();
  });

  it("counts typing as activity", () => {
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });

    jest.advanceTimersByTime(TEN_MINUTES - 1000);
    store.pulseTyping(postScope);
    jest.advanceTimersByTime(2000);
    expect(store.presence.idle).toBe(false);

    store.dispose();
  });

  it("reports the viewed circle and drops it when released", () => {
    mockConnection.runRpc.mockReturnValue(true);
    const store = new RealtimeActivityStore({ selfMemberId: SELF_MEMBER_ID });

    const unregister = store.registerViewingCircle(circle);
    jest.advanceTimersByTime(0);
    expect(lastActivityState()?.viewingCircle).toEqual(circle);

    unregister();
    jest.advanceTimersByTime(0);
    expect(lastActivityState()?.viewingCircle).toBeNull();

    store.dispose();
  });
});
