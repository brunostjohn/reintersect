import type { ConversationEventRow } from "$lib/components/agents/model/eventsToChatMessages";
import { describe, expect, it } from "vitest";
import {
  hasUncompactedHistory,
  isCompactionRowVisible,
  isLatestTurnCompacted,
  nextPendingCompactionExpiry,
  PENDING_COMPACTION_VISIBILITY_MAX_MS,
  toCompactionRow,
} from "$lib/components/agents/model/compactionRow";

const userEvent = (id: string) =>
  ({ id, userMessage: { id: `${id}-message` } }) as unknown as ConversationEventRow;

const assistantEvent = (id: string) =>
  ({ id, assistantMessage: { id: `${id}-message` } }) as unknown as ConversationEventRow;

const compactionEvent = (id: string, data: unknown, actorId: string | null = null) =>
  ({
    id,
    systemEvent: { id: `${id}-system`, kind: "compaction", actorId, data, createdAt: 1 },
  }) as unknown as ConversationEventRow;

describe("toCompactionRow", () => {
  it("marks rows with an actor as manual", () => {
    expect(toCompactionRow(compactionEvent("c1", { status: "pending" }, "member-1"))?.manual).toBe(
      true,
    );
    expect(toCompactionRow(compactionEvent("c2", { status: "pending" }))?.manual).toBe(false);
    expect(toCompactionRow(userEvent("u1"))).toBeNull();
  });
});

describe("hasUncompactedHistory", () => {
  it("is false for an empty transcript", () => {
    expect(hasUncompactedHistory([])).toBe(false);
  });

  it("is true when a transcript event follows the last checkpoint", () => {
    expect(
      hasUncompactedHistory([
        userEvent("u1"),
        compactionEvent("c1", { status: "done", summary: "s", durationMs: 1 }),
        userEvent("u2"),
      ]),
    ).toBe(true);
  });

  it("is false when a checkpoint is the last event", () => {
    expect(
      hasUncompactedHistory([
        userEvent("u1"),
        compactionEvent("c1", { status: "done", summary: "s", durationMs: 1 }),
      ]),
    ).toBe(false);
  });
});

describe("isLatestTurnCompacted", () => {
  const done = (id: string) => compactionEvent(id, { status: "done", summary: "s", durationMs: 1 });

  it("is false for an empty transcript", () => {
    expect(isLatestTurnCompacted([])).toBe(false);
  });

  it("allows a rewrite when the transcript has never been compacted", () => {
    expect(isLatestTurnCompacted([userEvent("u1"), assistantEvent("a1")])).toBe(false);
  });

  it("blocks when a manual checkpoint lands at the tail", () => {
    expect(isLatestTurnCompacted([userEvent("u1"), assistantEvent("a1"), done("c1")])).toBe(true);
  });

  it("blocks when an automatic checkpoint splits the turn", () => {
    expect(isLatestTurnCompacted([userEvent("u1"), done("c1"), assistantEvent("a1")])).toBe(true);
  });

  it("clears once a prompt follows the checkpoint", () => {
    expect(
      isLatestTurnCompacted([userEvent("u1"), done("c1"), userEvent("u2"), assistantEvent("a2")]),
    ).toBe(false);
  });

  it("ignores a pending checkpoint", () => {
    expect(
      isLatestTurnCompacted([
        userEvent("u1"),
        assistantEvent("a1"),
        compactionEvent("c1", { status: "pending" }),
      ]),
    ).toBe(false);
  });
});

describe("compaction marker spacing visibility", () => {
  const pending = toCompactionRow(compactionEvent("pending", { status: "pending" }));
  const completed = toCompactionRow(
    compactionEvent("done", { status: "done", summary: "s", durationMs: 5400 }),
  );

  it("keeps completed markers compact regardless of the turn phase or elapsed time", () => {
    expect(isCompactionRowVisible({ row: completed, working: false, nowMs: 1_000_000 })).toBe(true);
    expect(isCompactionRowVisible({ row: completed, working: true, nowMs: 1_000_000 })).toBe(true);
  });

  it("does not compact spacing for absent, stopped, or expired pending markers", () => {
    expect(isCompactionRowVisible({ row: null, working: true, nowMs: 1 })).toBe(false);
    expect(isCompactionRowVisible({ row: undefined, working: true, nowMs: 1 })).toBe(false);
    expect(isCompactionRowVisible({ row: pending, working: false, nowMs: 1 })).toBe(false);
    expect(
      isCompactionRowVisible({
        row: pending,
        working: true,
        nowMs: PENDING_COMPACTION_VISIBILITY_MAX_MS + 1,
      }),
    ).toBe(false);
  });

  it("retains the full pending window and tolerates a future event timestamp", () => {
    expect(
      isCompactionRowVisible({
        row: pending,
        working: true,
        nowMs: PENDING_COMPACTION_VISIBILITY_MAX_MS,
      }),
    ).toBe(true);
    expect(isCompactionRowVisible({ row: pending, working: true, nowMs: 0 })).toBe(true);
  });

  it("schedules only future pending expirations and advances to the next marker", () => {
    const later = {
      eventId: "later",
      createdAt: 501,
      manual: false,
      state: { status: "pending" as const },
    };
    const rows = [null, completed, later, pending];
    const pendingExpiry = PENDING_COMPACTION_VISIBILITY_MAX_MS + 1;
    const laterExpiry = later.createdAt + PENDING_COMPACTION_VISIBILITY_MAX_MS;

    expect(nextPendingCompactionExpiry({ rows, nowMs: 1 })).toBe(pendingExpiry);
    expect(nextPendingCompactionExpiry({ rows, nowMs: pendingExpiry })).toBe(laterExpiry);
    expect(nextPendingCompactionExpiry({ rows, nowMs: laterExpiry })).toBeNull();
    expect(nextPendingCompactionExpiry({ rows: [], nowMs: 1 })).toBeNull();
  });
});
