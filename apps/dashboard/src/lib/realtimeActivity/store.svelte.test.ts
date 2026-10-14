import type { ActivitySnapshot, ActivityState } from "@reintersect/effect/schema";
import { ActivityStateSchema } from "@reintersect/effect/schema";
import { Effect, Schema } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeActivityStore } from "./store.svelte";

interface MockConnectionOptions {
  readonly getDesiredState: () => ActivityState;
  readonly hasDesiredState: () => boolean;
  readonly onListenerReady: () => void;
  readonly onSnapshot: (snapshot: ActivitySnapshot) => void;
  readonly onStreamClosed: () => void;
}

type MockActivityClient = (method: string, payload: unknown) => Effect.Effect<void>;

const connectionMock = vi.hoisted(() => ({
  disconnect: vi.fn(),
  dispose: vi.fn(),
  ensureConnected: vi.fn(),
  options: null as MockConnectionOptions | null,
  runRpc: vi.fn(),
}));
const documentHasFocus = vi.fn();

vi.mock("$lib/realtimeActivity/connection", () => ({
  RealtimeActivityConnection: class RealtimeActivityConnectionMock {
    constructor(options: MockConnectionOptions) {
      connectionMock.options = options;
    }

    disconnect() {
      connectionMock.disconnect();
    }

    dispose() {
      connectionMock.dispose();
    }

    ensureConnected() {
      connectionMock.ensureConnected();
    }

    runRpc(effect: unknown) {
      return connectionMock.runRpc(effect);
    }
  },
}));

vi.mock("$lib/stores/idle.svelte", async (importOriginal) => {
  const actual = await importOriginal<typeof import("$lib/stores/idle.svelte")>();
  return {
    ...actual,
    useIsIdle: (timeout: Parameters<typeof actual.useIsIdle>[0]) =>
      new actual.IdleStore().track(timeout),
  };
});

const postScope = { kind: "post", postId: "post-1" } as const;

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: "visible",
  });
  Object.defineProperty(document, "hasFocus", {
    configurable: true,
    value: documentHasFocus,
  });
  documentHasFocus.mockReturnValue(true);
  connectionMock.options = null;
  connectionMock.runRpc.mockReturnValue(false);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

const makeStore = () => {
  let store: RealtimeActivityStore | undefined;
  const cleanup = $effect.root(() => {
    store = new RealtimeActivityStore();
  });
  flushSync();
  if (!store) throw new Error("Expected realtime activity store");
  return { cleanup, store };
};

const sentActivityStates = () =>
  connectionMock.runRpc.mock.calls.flatMap(([send]) => {
    const client = vi.fn<MockActivityClient>(() => Effect.void);
    Effect.runSync((send as (client: MockActivityClient) => Effect.Effect<unknown>)(client));
    return client.mock.calls.flatMap(([method, payload]) =>
      method === "SetActivityState" ? [Schema.decodeUnknownSync(ActivityStateSchema)(payload)] : [],
    );
  });

describe("RealtimeActivityStore typing pulses", () => {
  it("flushes a cold-connection typing pulse when the listener becomes ready", () => {
    const { cleanup, store } = makeStore();

    store.pulseTyping(postScope, "member-1");

    expect(connectionMock.ensureConnected).toHaveBeenCalled();
    expect(connectionMock.runRpc).toHaveBeenCalledOnce();

    connectionMock.runRpc.mockReturnValue(true);
    connectionMock.options?.onListenerReady();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(2);
    const sendPulse = connectionMock.runRpc.mock.calls[1]?.[0] as (
      client: MockActivityClient,
    ) => Effect.Effect<void>;
    const client = vi.fn<MockActivityClient>(() => Effect.void);
    Effect.runSync(sendPulse(client));
    expect(client).toHaveBeenCalledExactlyOnceWith("PulseTyping", { scope: postScope });

    store.dispose();
    cleanup();
  });

  it("does not flush a pending pulse after typing becomes idle", () => {
    const { cleanup, store } = makeStore();

    store.pulseTyping(postScope, "member-1");
    vi.advanceTimersByTime(5000);
    const callsAfterIdle = connectionMock.runRpc.mock.calls.length;

    connectionMock.runRpc.mockReturnValue(true);
    connectionMock.options?.onListenerReady();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(callsAfterIdle);

    store.dispose();
    cleanup();
  });

  it("keeps a pending pulse active through a brief typing pause", () => {
    const { cleanup, store } = makeStore();

    store.pulseTyping(postScope, "member-1");
    vi.advanceTimersByTime(3000);

    connectionMock.runRpc.mockReturnValue(true);
    connectionMock.options?.onListenerReady();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(2);
    const sendPulse = connectionMock.runRpc.mock.calls[1]?.[0] as (
      client: MockActivityClient,
    ) => Effect.Effect<void>;
    const client = vi.fn<MockActivityClient>(() => Effect.void);
    Effect.runSync(sendPulse(client));
    expect(client).toHaveBeenCalledExactlyOnceWith("PulseTyping", { scope: postScope });

    store.dispose();
    cleanup();
  });
});

describe("RealtimeActivityStore typing snapshots", () => {
  it("clears typers immediately after the minimum display has elapsed", () => {
    const { cleanup, store } = makeStore();
    const unregister = store.registerTypingScope(postScope, "member-1");

    connectionMock.options?.onSnapshot({
      kind: "typingSnapshot",
      scope: postScope,
      memberIds: ["member-2"],
    });
    vi.advanceTimersByTime(1500);
    connectionMock.options?.onSnapshot({
      kind: "typingSnapshot",
      scope: postScope,
      memberIds: [],
    });

    expect(store.getTypers(postScope, "member-1")).toStrictEqual([]);

    unregister();
    store.dispose();
    cleanup();
  });

  it("keeps a short typing snapshot visible for the minimum display", () => {
    const { cleanup, store } = makeStore();
    const unregister = store.registerTypingScope(postScope, "member-1");

    connectionMock.options?.onSnapshot({
      kind: "typingSnapshot",
      scope: postScope,
      memberIds: ["member-2"],
    });
    connectionMock.options?.onSnapshot({
      kind: "typingSnapshot",
      scope: postScope,
      memberIds: [],
    });

    expect(store.getTypers(postScope, "member-1")).toStrictEqual(["member-2"]);
    vi.advanceTimersByTime(999);
    expect(store.getTypers(postScope, "member-1")).toStrictEqual(["member-2"]);
    vi.advanceTimersByTime(1);
    expect(store.getTypers(postScope, "member-1")).toStrictEqual([]);

    unregister();
    store.dispose();
    cleanup();
  });
});

describe("RealtimeActivityStore DM viewing", () => {
  it("sends the viewed DM on visible, hidden, and refocused transitions", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    store.setNotificationStreamReady(true);
    const unregister = store.registerViewingDm("member-2");
    flushSync();
    await Promise.resolve();

    expect(connectionMock.options?.hasDesiredState()).toBe(true);
    expect(sentActivityStates().map(({ viewingDmMemberId }) => viewingDmMemberId)).toStrictEqual([
      "member-2",
    ]);
    expect(sentActivityStates().map(({ focused }) => focused)).toStrictEqual([true]);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    flushSync();
    await Promise.resolve();

    expect(sentActivityStates().map(({ viewingDmMemberId }) => viewingDmMemberId)).toStrictEqual([
      "member-2",
      null,
    ]);
    expect(sentActivityStates().map(({ focused }) => focused)).toStrictEqual([true, false]);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    flushSync();
    await Promise.resolve();

    expect(sentActivityStates().map(({ viewingDmMemberId }) => viewingDmMemberId)).toStrictEqual([
      "member-2",
      null,
      "member-2",
    ]);
    expect(sentActivityStates().map(({ focused }) => focused)).toStrictEqual([true, false, true]);

    unregister();
    expect(connectionMock.options?.hasDesiredState()).toBe(true);

    store.dispose();
    cleanup();
  });

  it("keeps same-DM presence until the final registration is removed", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    store.setNotificationStreamReady(true);
    const unregisterFirst = store.registerViewingDm("member-2");
    const unregisterSecond = store.registerViewingDm("member-2");
    flushSync();
    await Promise.resolve();

    expect(connectionMock.options?.hasDesiredState()).toBe(true);
    expect(sentActivityStates().at(-1)?.viewingDmMemberId).toBe("member-2");

    unregisterFirst();
    flushSync();
    await Promise.resolve();
    expect(connectionMock.options?.hasDesiredState()).toBe(true);
    expect(sentActivityStates().at(-1)?.viewingDmMemberId).toBe("member-2");

    unregisterSecond();
    flushSync();
    await Promise.resolve();
    expect(connectionMock.options?.hasDesiredState()).toBe(true);
    expect(sentActivityStates().at(-1)?.viewingDmMemberId).toBeNull();

    store.dispose();
    cleanup();
  });

  it("clears DM presence on window blur and restores it on focus", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    store.setNotificationStreamReady(true);
    const unregister = store.registerViewingDm("member-2");
    flushSync();
    await Promise.resolve();

    documentHasFocus.mockReturnValue(false);
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(0);
    flushSync();
    await Promise.resolve();

    documentHasFocus.mockReturnValue(true);
    window.dispatchEvent(new Event("focus"));
    flushSync();
    await Promise.resolve();

    expect(sentActivityStates().map(({ viewingDmMemberId }) => viewingDmMemberId)).toStrictEqual([
      "member-2",
      null,
      "member-2",
    ]);

    unregister();
    store.dispose();
    cleanup();
  });
});

describe("RealtimeActivityStore circle viewing", () => {
  const board = { teamId: "team-1", view: "board" } as const;
  const table = { teamId: "team-1", view: "table" } as const;

  const setVisibility = async (visibilityState: DocumentVisibilityState) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: visibilityState,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    flushSync();
    await Promise.resolve();
  };

  it("sends the viewed circle view only while the tab is visible", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    const unregister = store.registerViewingCircle(board);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.options?.hasDesiredState()).toBe(true);

    await setVisibility("hidden");
    await setVisibility("visible");

    expect(sentActivityStates().map(({ viewingCircle }) => viewingCircle)).toStrictEqual([
      board,
      null,
      board,
    ]);

    unregister();
    flushSync();
    await Promise.resolve();

    expect(sentActivityStates().at(-1)?.viewingCircle).toBeNull();
    expect(connectionMock.options?.hasDesiredState()).toBe(false);

    store.dispose();
    cleanup();
  });

  it("moves to the next view when the previous one unregisters", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    const unregisterBoard = store.registerViewingCircle(board);
    const unregisterTable = store.registerViewingCircle(table);
    flushSync();
    await Promise.resolve();

    expect(sentActivityStates().at(-1)?.viewingCircle).toStrictEqual(board);

    unregisterBoard();
    flushSync();
    await Promise.resolve();

    expect(sentActivityStates().at(-1)?.viewingCircle).toStrictEqual(table);

    unregisterTable();
    flushSync();
    await Promise.resolve();

    expect(sentActivityStates().at(-1)?.viewingCircle).toBeNull();

    store.dispose();
    cleanup();
  });

  it("keeps a circle view until its last registration is removed", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    const unregisterFirst = store.registerViewingCircle(board);
    const unregisterSecond = store.registerViewingCircle({ ...board });
    flushSync();
    await Promise.resolve();

    unregisterFirst();
    flushSync();
    await Promise.resolve();

    expect(sentActivityStates().at(-1)?.viewingCircle).toStrictEqual(board);

    unregisterSecond();
    flushSync();
    await Promise.resolve();

    expect(sentActivityStates().at(-1)?.viewingCircle).toBeNull();

    store.dispose();
    cleanup();
  });
});

describe("RealtimeActivityStore focused presence", () => {
  it("advertises focus only while the notification stream is ready", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();

    expect(connectionMock.options?.hasDesiredState()).toBe(false);
    expect(connectionMock.options?.getDesiredState().focused).toBe(false);
    expect(connectionMock.ensureConnected).not.toHaveBeenCalled();

    store.setNotificationStreamReady(true);
    flushSync();
    await Promise.resolve();
    expect(connectionMock.options?.hasDesiredState()).toBe(true);
    expect(connectionMock.options?.getDesiredState().focused).toBe(true);
    expect(connectionMock.ensureConnected).toHaveBeenCalled();

    store.setNotificationStreamReady(false);
    flushSync();
    await Promise.resolve();
    expect(connectionMock.options?.hasDesiredState()).toBe(false);
    expect(sentActivityStates().at(-1)?.focused).toBe(false);

    store.setNotificationStreamReady(true);
    flushSync();
    await Promise.resolve();

    documentHasFocus.mockReturnValue(false);
    window.dispatchEvent(new Event("blur"));
    expect(connectionMock.options?.getDesiredState().focused).toBe(true);

    vi.advanceTimersByTime(0);
    flushSync();
    await Promise.resolve();
    expect(connectionMock.options?.hasDesiredState()).toBe(false);
    expect(sentActivityStates().at(-1)?.focused).toBe(false);

    documentHasFocus.mockReturnValue(true);
    window.dispatchEvent(new Event("focus"));
    flushSync();
    await Promise.resolve();
    expect(connectionMock.options?.hasDesiredState()).toBe(true);
    expect(sentActivityStates().at(-1)?.focused).toBe(true);

    store.dispose();
    cleanup();
  });

  it("does not flicker unfocused when focus moves into a same-page iframe", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    store.setNotificationStreamReady(true);
    flushSync();
    await Promise.resolve();

    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(0);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.options?.getDesiredState().focused).toBe(true);
    expect(sentActivityStates().map(({ focused }) => focused)).not.toContain(false);

    store.dispose();
    cleanup();
  });

  it("stops advertising focus after a minute without user activity", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    store.setNotificationStreamReady(true);
    flushSync();
    await Promise.resolve();
    expect(sentActivityStates().at(-1)?.focused).toBe(true);

    vi.advanceTimersByTime(60_000);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.options?.getDesiredState().focused).toBe(false);
    expect(connectionMock.options?.hasDesiredState()).toBe(false);
    expect(sentActivityStates().at(-1)?.focused).toBe(false);

    store.dispose();
    cleanup();
  });

  it.each(["pointermove", "keydown", "focus"])(
    "restores advertised focus after idle on %s",
    async (eventName) => {
      connectionMock.runRpc.mockReturnValue(true);
      const { cleanup, store } = makeStore();
      store.setNotificationStreamReady(true);
      vi.advanceTimersByTime(60_000);
      flushSync();
      await Promise.resolve();
      expect(sentActivityStates().at(-1)?.focused).toBe(false);

      window.dispatchEvent(new Event(eventName));
      flushSync();
      await Promise.resolve();

      expect(connectionMock.options?.getDesiredState().focused).toBe(true);
      expect(connectionMock.options?.hasDesiredState()).toBe(true);
      expect(sentActivityStates().at(-1)?.focused).toBe(true);

      store.dispose();
      cleanup();
    },
  );

  it("keeps advertising focus while user activity continues", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    store.setNotificationStreamReady(true);
    flushSync();
    await Promise.resolve();

    vi.advanceTimersByTime(45_000);
    window.dispatchEvent(new Event("keydown"));
    vi.advanceTimersByTime(45_000);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.options?.getDesiredState().focused).toBe(true);
    expect(sentActivityStates().map(({ focused }) => focused)).not.toContain(false);

    store.dispose();
    cleanup();
  });

  it("does not restore focus from input in a hidden tab", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    store.setNotificationStreamReady(true);
    flushSync();
    await Promise.resolve();

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("keydown"));
    vi.advanceTimersByTime(60_000);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.options?.getDesiredState().focused).toBe(false);

    store.dispose();
    cleanup();
  });
});

describe("RealtimeActivityStore activity state resend", () => {
  const runSend = (call: unknown, client: MockActivityClient) =>
    Effect.runPromise(
      (call as (rpcClient: MockActivityClient) => Effect.Effect<unknown, unknown>)(client).pipe(
        Effect.catchAll(() => Effect.void),
      ),
    );

  it("re-sends the activity state after a failed SetActivityState", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();

    const unregister = store.registerViewingAgentConversation("conversation-1");
    flushSync();
    await Promise.resolve();

    expect(connectionMock.runRpc).toHaveBeenCalledOnce();

    const failingClient = vi.fn<MockActivityClient>(
      () => Effect.fail("boom") as unknown as Effect.Effect<void>,
    );
    await runSend(connectionMock.runRpc.mock.calls[0]?.[0], failingClient);

    vi.advanceTimersByTime(2000);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(2);

    const succeedingClient = vi.fn<MockActivityClient>(() => Effect.void);
    await runSend(connectionMock.runRpc.mock.calls[1]?.[0], succeedingClient);
    expect(succeedingClient).toHaveBeenCalledWith("SetActivityState", expect.anything());

    vi.advanceTimersByTime(10_000);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(2);

    unregister();
    store.dispose();
    cleanup();
  });

  it("re-asserts a newly watched typing scope the server may not authorize yet", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();

    const unregister = store.registerTypingScope(postScope, "member-1");
    flushSync();
    await Promise.resolve();

    expect(connectionMock.runRpc).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(2000);
    flushSync();
    await Promise.resolve();

    expect(
      sentActivityStates().map(({ watchedTypingScopes }) => watchedTypingScopes.length),
    ).toStrictEqual([1, 1]);

    vi.advanceTimersByTime(10_000);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(2);

    unregister();
    store.dispose();
    cleanup();
  });

  it("does not re-assert the activity state for an already watched scope", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();

    const unregisterFirst = store.registerTypingScope(postScope, "member-1");
    flushSync();
    await Promise.resolve();
    vi.advanceTimersByTime(2000);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(2);

    const unregisterSecond = store.registerTypingScope(postScope, "member-1");
    flushSync();
    await Promise.resolve();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(3);

    vi.advanceTimersByTime(10_000);
    flushSync();
    await Promise.resolve();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(3);

    unregisterFirst();
    unregisterSecond();
    store.dispose();
    cleanup();
  });
});

describe("RealtimeActivityStore online presence", () => {
  it("holds the connection and reports online only while presence is tracked", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();

    expect(connectionMock.options?.getDesiredState().online).toBe(false);
    expect(connectionMock.options?.hasDesiredState()).toBe(false);

    const stop = store.presence.track();
    await Promise.resolve();

    expect(connectionMock.options?.hasDesiredState()).toBe(true);
    expect(connectionMock.ensureConnected).toHaveBeenCalled();
    expect(sentActivityStates().at(-1)?.online).toBe(true);

    stop();
    await Promise.resolve();

    expect(connectionMock.options?.hasDesiredState()).toBe(false);
    expect(sentActivityStates().at(-1)?.online).toBe(false);

    store.dispose();
    cleanup();
  });

  it("reports idle after ten quiet minutes and active again on input", async () => {
    connectionMock.runRpc.mockReturnValue(true);
    const { cleanup, store } = makeStore();
    const stop = store.presence.track();
    await Promise.resolve();

    expect(sentActivityStates().at(-1)).toMatchObject({ online: true, idle: false });

    vi.advanceTimersByTime(600_000);
    flushSync();
    await Promise.resolve();

    expect(store.presence.idle).toBe(true);
    expect(connectionMock.options?.hasDesiredState()).toBe(true);
    expect(sentActivityStates().at(-1)).toMatchObject({ online: true, idle: true });

    window.dispatchEvent(new Event("pointermove"));
    flushSync();
    await Promise.resolve();

    expect(store.presence.idle).toBe(false);
    expect(sentActivityStates().at(-1)).toMatchObject({ online: true, idle: false });

    stop();
    store.dispose();
    cleanup();
  });

  it("keeps dots through a reconnect until the next snapshot replaces them", () => {
    const { cleanup, store } = makeStore();
    const stop = store.presence.track();

    connectionMock.options?.onSnapshot({ kind: "onlineSnapshot", memberIds: ["member-2"] });
    expect(store.presence.isOnline("member-2")).toBe(true);

    connectionMock.options?.onStreamClosed();
    expect(store.presence.isOnline("member-2")).toBe(true);

    connectionMock.options?.onSnapshot({ kind: "onlineSnapshot", memberIds: ["member-3"] });
    expect(store.presence.isOnline("member-2")).toBe(false);
    expect(store.presence.isOnline("member-3")).toBe(true);

    store.dispose();
    expect(store.presence.isOnline("member-3")).toBe(false);

    stop();
    cleanup();
  });
});
