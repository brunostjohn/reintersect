import type { ActivitySnapshot, ActivityState } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeActivityStore } from "./store.svelte";

interface MockConnectionOptions {
  readonly getDesiredState: () => ActivityState;
  readonly hasDesiredState: () => boolean;
  readonly onListenerReady: () => void;
  readonly onSnapshot: (snapshot: ActivitySnapshot) => void;
  readonly onStreamClosed: () => void;
}

const connectionMock = vi.hoisted(() => ({
  disconnect: vi.fn(),
  dispose: vi.fn(),
  ensureConnected: vi.fn(),
  options: null as MockConnectionOptions | null,
  runRpc: vi.fn(),
}));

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

const postScope = { kind: "post", postId: "post-1" } as const;

beforeEach(() => {
  vi.useFakeTimers();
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
  if (!store) throw new Error("Expected realtime activity store");
  return { cleanup, store };
};

describe("RealtimeActivityStore typing pulses", () => {
  it("flushes a cold-connection typing pulse when the listener becomes ready", () => {
    const { cleanup, store } = makeStore();

    store.pulseTyping(postScope, "member-1");

    expect(connectionMock.ensureConnected).toHaveBeenCalledOnce();
    expect(connectionMock.runRpc).toHaveBeenCalledOnce();

    connectionMock.runRpc.mockReturnValue(true);
    connectionMock.options?.onListenerReady();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(2);
    const sendPulse = connectionMock.runRpc.mock.calls[1]?.[0] as (
      client: ReturnType<typeof vi.fn>,
    ) => Effect.Effect<void>;
    const client = vi.fn(() => Effect.void);
    sendPulse(client);
    expect(client).toHaveBeenCalledExactlyOnceWith("PulseTyping", { scope: postScope });

    store.dispose();
    cleanup();
  });

  it("does not flush a pending pulse after typing becomes idle", () => {
    const { cleanup, store } = makeStore();

    store.pulseTyping(postScope, "member-1");
    vi.advanceTimersByTime(3000);
    const callsAfterIdle = connectionMock.runRpc.mock.calls.length;

    connectionMock.runRpc.mockReturnValue(true);
    connectionMock.options?.onListenerReady();

    expect(connectionMock.runRpc).toHaveBeenCalledTimes(callsAfterIdle);

    store.dispose();
    cleanup();
  });
});
