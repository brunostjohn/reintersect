import { describe, expect, it, vi } from "vitest";
import { dispatchActivityStreamEvent } from "./connection";

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));
vi.mock("$lib/effect", () => ({ RealtimeActivityRPCClient: { layer: {} } }));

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
