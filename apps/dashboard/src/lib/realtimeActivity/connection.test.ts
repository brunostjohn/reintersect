import { Socket } from "@effect/platform";
import { RpcClientError } from "@effect/rpc/RpcClientError";
import { captureException } from "@sentry/sveltekit";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import {
  dispatchActivityStreamEvent,
  isRecoverableSocketFailure,
  RealtimeActivityConnection,
} from "./connection";

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));
vi.mock("$lib/effect", async () => {
  const { Context, Layer, Stream } = await import("effect");
  const client = (request: string) =>
    request === "ListenActivity"
      ? Stream.concat(Stream.succeed({ kind: "activityReady" }), Stream.never)
      : Effect.void;
  const RealtimeActivityRPCClient = Context.GenericTag("TestRealtimeActivityRPCClient");

  return {
    RealtimeActivityRPCClient: Object.assign(RealtimeActivityRPCClient, {
      layer: Layer.succeed(RealtimeActivityRPCClient, client),
    }),
  };
});

const NORMAL_CLOSURE = 1000;
const POLICY_VIOLATION = 1008;

const makeDesiredState = () => ({
  focused: true,
  observedPostIds: [],
  watchedTypingScopes: [],
  viewingAgentConversationId: null,
  viewingDmMemberId: null,
  viewingPostId: "post-1",
});

const makeConnection = (getDesiredState = makeDesiredState) => {
  const onListenerReady = vi.fn();
  const onStreamClosed = vi.fn();
  const connection = new RealtimeActivityConnection({
    getDesiredState,
    hasDesiredState: () => true,
    onListenerReady,
    onSnapshot: vi.fn(),
    onStreamClosed,
  });

  return { connection, onListenerReady, onStreamClosed };
};

const wrapSocketError = (cause: Socket.SocketError) =>
  new RpcClientError({
    reason: "Protocol",
    message: "Error in socket",
    cause,
  });

describe("isRecoverableSocketFailure", () => {
  it("recognizes Mobile Safari-style read failures", () => {
    const readFailure = new Socket.SocketGenericError({
      reason: "Read",
      cause: new Event("error"),
    });

    expect(isRecoverableSocketFailure(readFailure)).toBe(true);
    expect(isRecoverableSocketFailure(wrapSocketError(readFailure))).toBe(true);
  });

  it("uses Effect's socket policy for clean closures", () => {
    const close = new Socket.SocketCloseError({ reason: "Close", code: NORMAL_CLOSURE });

    expect(isRecoverableSocketFailure(close)).toBe(true);
    expect(isRecoverableSocketFailure(wrapSocketError(close))).toBe(true);
  });

  it("preserves actionable socket failures", () => {
    const policyClose = new Socket.SocketCloseError({
      reason: "Close",
      code: POLICY_VIOLATION,
    });
    const writeFailure = new Socket.SocketGenericError({
      reason: "Write",
      cause: new Error("write failed"),
    });

    expect(isRecoverableSocketFailure(wrapSocketError(policyClose))).toBe(false);
    expect(isRecoverableSocketFailure(wrapSocketError(writeFailure))).toBe(false);
    expect(isRecoverableSocketFailure(new Error("boom"))).toBe(false);
  });
});

describe("dispatchActivityStreamEvent", () => {
  it("marks the listener ready without forwarding a control event as a snapshot", () => {
    const onReady = vi.fn();
    const onSnapshot = vi.fn();

    dispatchActivityStreamEvent({ kind: "activityReady" }, { onReady, onSnapshot });

    expect(onReady).toHaveBeenCalledOnce();
    expect(onSnapshot).not.toHaveBeenCalled();
  });

  it("forwards presence snapshots without marking the listener ready", () => {
    const onReady = vi.fn();
    const onSnapshot = vi.fn();
    const snapshot = {
      kind: "viewingSnapshot",
      postId: "post-1",
      memberIds: ["member-1"],
    } as const;

    dispatchActivityStreamEvent(snapshot, { onReady, onSnapshot });

    expect(onReady).not.toHaveBeenCalled();
    expect(onSnapshot).toHaveBeenCalledExactlyOnceWith(snapshot);
  });
});

describe("RealtimeActivityConnection", () => {
  it("defers reading desired state until synchronous registrations settle", async () => {
    const getDesiredState = vi.fn(makeDesiredState);
    const { connection } = makeConnection(getDesiredState);

    connection.ensureConnected();

    expect(getDesiredState).not.toHaveBeenCalled();

    await Promise.resolve();

    expect(getDesiredState).toHaveBeenCalledOnce();
    connection.dispose();
  });

  it("coalesces synchronous connection requests", async () => {
    const getDesiredState = vi.fn(makeDesiredState);
    const { connection } = makeConnection(getDesiredState);

    connection.ensureConnected();
    connection.ensureConnected();
    connection.ensureConnected();

    await Promise.resolve();

    expect(getDesiredState).toHaveBeenCalledOnce();
    connection.dispose();
  });

  it("cancels a scheduled connection when disconnected", async () => {
    const getDesiredState = vi.fn(makeDesiredState);
    const { connection } = makeConnection(getDesiredState);

    connection.ensureConnected();
    connection.disconnect();

    await Promise.resolve();

    expect(getDesiredState).not.toHaveBeenCalled();
    connection.dispose();
  });

  it("interrupts the active command and drops queued commands on disposal", async () => {
    const activeCommandStarted = Promise.withResolvers<void>();
    const activeCommandInterrupted = Promise.withResolvers<void>();
    const queuedCommand = vi.fn();
    const { connection, onListenerReady } = makeConnection();
    vi.mocked(captureException).mockClear();

    connection.ensureConnected();
    await vi.waitFor(() => expect(onListenerReady).toHaveBeenCalledOnce());

    expect(
      connection.runRpc(() =>
        Effect.gen(function* () {
          activeCommandStarted.resolve();
          return yield* Effect.never;
        }).pipe(Effect.onInterrupt(() => Effect.sync(() => activeCommandInterrupted.resolve()))),
      ),
    ).toBe(true);
    await activeCommandStarted.promise;

    expect(connection.runRpc(() => Effect.sync(queuedCommand))).toBe(true);
    connection.dispose();
    connection.dispose();
    await activeCommandInterrupted.promise;

    expect(connection.isReady).toBe(false);
    expect(connection.runRpc(() => Effect.void)).toBe(false);
    expect(queuedCommand).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });

  it("drops commands from a disconnected listener generation", async () => {
    const activeCommandStarted = Promise.withResolvers<void>();
    const activeCommandInterrupted = Promise.withResolvers<void>();
    const staleCommand = vi.fn();
    const currentCommand = vi.fn();
    const { connection, onListenerReady } = makeConnection();

    connection.ensureConnected();
    await vi.waitFor(() => expect(onListenerReady).toHaveBeenCalledOnce());

    expect(
      connection.runRpc(() =>
        Effect.gen(function* () {
          activeCommandStarted.resolve();
          return yield* Effect.never;
        }).pipe(Effect.onInterrupt(() => Effect.sync(() => activeCommandInterrupted.resolve()))),
      ),
    ).toBe(true);
    await activeCommandStarted.promise;
    expect(connection.runRpc(() => Effect.sync(staleCommand))).toBe(true);

    connection.disconnect();
    await activeCommandInterrupted.promise;

    expect(connection.runRpc(() => Effect.void)).toBe(false);
    expect(staleCommand).not.toHaveBeenCalled();

    connection.ensureConnected();
    await vi.waitFor(() => expect(onListenerReady).toHaveBeenCalledTimes(2));
    expect(connection.runRpc(() => Effect.sync(currentCommand))).toBe(true);
    await vi.waitFor(() => expect(currentCommand).toHaveBeenCalledOnce());

    connection.dispose();
  });

  it("continues processing after a command defect", async () => {
    const defect = new Error("command defect");
    const nextCommand = vi.fn();
    const { connection, onListenerReady } = makeConnection();
    vi.mocked(captureException).mockClear();

    connection.ensureConnected();
    await vi.waitFor(() => expect(onListenerReady).toHaveBeenCalledOnce());

    expect(connection.runRpc(() => Effect.die(defect))).toBe(true);
    expect(connection.runRpc(() => Effect.sync(nextCommand))).toBe(true);
    await vi.waitFor(() => expect(nextCommand).toHaveBeenCalledOnce());

    expect(captureException).toHaveBeenCalledExactlyOnceWith(defect);
    connection.dispose();
  });
});
