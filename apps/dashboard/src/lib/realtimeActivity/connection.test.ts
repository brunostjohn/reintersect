import { Socket } from "@effect/platform";
import { RpcClientError } from "@effect/rpc/RpcClientError";
import { describe, expect, it, vi } from "vitest";
import { dispatchActivityStreamEvent, isRecoverableSocketFailure } from "./connection";

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));
vi.mock("$lib/effect", () => ({ RealtimeActivityRPCClient: { layer: {} } }));

const NORMAL_CLOSURE = 1000;
const POLICY_VIOLATION = 1008;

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
