import { describe, expect, it } from "@effect/vitest";
import { connectorResourceWriteUnchanged } from "./unchanged";

const NOW = new Date("2026-10-16T10:00:00.000Z");

const STORED = {
  title: "Fix upload",
  externalUpdatedAt: new Date("2026-10-15T00:00:00.000Z"),
  details: { version: 3, _tag: "github", labels: ["bug"] },
  syncedAt: new Date(NOW.getTime() - 5000),
};

describe("connectorResourceWriteUnchanged", () => {
  it("treats a write that repeats the stored row, details in any key order, as unchanged", () => {
    expect(
      connectorResourceWriteUnchanged({
        stored: STORED,
        write: {
          title: "Fix upload",
          externalUpdatedAt: new Date("2026-10-15T00:00:00.000Z"),
          details: { _tag: "github", labels: ["bug"], version: 3 },
          syncedAt: NOW,
        },
        now: NOW,
      }),
    ).toBe(true);
  });

  it("writes when a field differs", () => {
    expect(
      connectorResourceWriteUnchanged({
        stored: STORED,
        write: { ...STORED, details: { ...STORED.details, labels: ["bug", "p1"] }, syncedAt: NOW },
        now: NOW,
      }),
    ).toBe(false);
  });

  it("renews a sync stamp once it is 30 seconds old, and stamps a row never synced", () => {
    expect(
      connectorResourceWriteUnchanged({
        stored: { ...STORED, syncedAt: new Date(NOW.getTime() - 30_000) },
        write: { ...STORED, syncedAt: NOW },
        now: NOW,
      }),
    ).toBe(false);
    expect(
      connectorResourceWriteUnchanged({
        stored: { ...STORED, syncedAt: null },
        write: { ...STORED, syncedAt: NOW },
        now: NOW,
      }),
    ).toBe(false);
  });

  it("keeps a pending row unsynced without a write, and ignores the stamp a write leaves out", () => {
    expect(
      connectorResourceWriteUnchanged({
        stored: { ...STORED, syncedAt: null },
        write: { ...STORED, syncedAt: null },
        now: NOW,
      }),
    ).toBe(true);
    expect(
      connectorResourceWriteUnchanged({
        stored: { ...STORED, syncedAt: new Date(0) },
        write: { title: "Fix upload" },
        now: NOW,
      }),
    ).toBe(true);
  });
});
