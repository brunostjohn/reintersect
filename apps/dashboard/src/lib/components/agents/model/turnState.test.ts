import { describe, expect, it } from "vitest";
import { getTurnPhase } from "$lib/components/agents/model/turnState";

const settled = {
  status: "ready",
  ongoingStreamId: null,
  isPendingGeneration: false,
  hasExhaustedReconnects: false,
  isStopping: false,
  isAwaitingUser: false,
  isCompacting: false,
} as const;

describe("getTurnPhase", () => {
  it("reports a settled turn once nothing is in flight", () => {
    expect(getTurnPhase(settled)).toBe("settled");
    expect(getTurnPhase({ ...settled, status: "error" })).toBe("settled");
  });

  it("reports work while the transport is active", () => {
    expect(getTurnPhase({ ...settled, status: "submitted" })).toBe("working");
    expect(getTurnPhase({ ...settled, status: "streaming" })).toBe("working");
  });

  it("keeps reporting work when the stream outlives an idle transport", () => {
    expect(getTurnPhase({ ...settled, ongoingStreamId: "stream-1" })).toBe("working");
  });

  it("reports work while the generation is queued but not yet streaming", () => {
    expect(getTurnPhase({ ...settled, isPendingGeneration: true })).toBe("working");
  });

  it("settles once reconnects are exhausted so the error card can take over", () => {
    expect(
      getTurnPhase({ ...settled, ongoingStreamId: "stream-1", hasExhaustedReconnects: true }),
    ).toBe("settled");
  });

  it("treats a pending stop as work so the turn cannot look finished mid-abort", () => {
    expect(getTurnPhase({ ...settled, isStopping: true })).toBe("working");
  });

  it("treats a manual compaction as work so edits and regenerates stay closed", () => {
    expect(getTurnPhase({ ...settled, isCompacting: true })).toBe("working");
    expect(getTurnPhase({ ...settled, isCompacting: true, isAwaitingUser: true })).toBe(
      "awaiting-user",
    );
  });

  it("distinguishes waiting on the user from working", () => {
    expect(getTurnPhase({ ...settled, isAwaitingUser: true })).toBe("awaiting-user");
  });

  it("prefers work over waiting while the transport is still streaming", () => {
    expect(getTurnPhase({ ...settled, status: "streaming", isAwaitingUser: true })).toBe("working");
  });
});
