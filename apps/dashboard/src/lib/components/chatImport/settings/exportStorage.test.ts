import { describe, expect, it } from "vitest";
import { exportSummary } from "./exportStorage";
import {
  STORY_STARTED_AT,
  storyDeletedPart,
  storyDiscordRow,
  storyHistoryRow,
  storyLatestRow,
  storyStoredPart,
} from "./importsStoryFixtures";

const historyWith = (overrides: Parameters<typeof storyLatestRow>[0]) =>
  storyHistoryRow(storyLatestRow({ source: "export", ...overrides }));

describe("exportSummary", () => {
  it("reports nothing when no export was uploaded", () => {
    expect(exportSummary([historyWith({ source: "oauth" })])).toStrictEqual({ kind: "none" });
  });

  it("totals the stored parts across imports and flags failed ones", () => {
    const summary = exportSummary([
      historyWith({
        status: "completed",
        exportParts: [
          storyStoredPart({ id: "1", status: "imported" }),
          storyStoredPart({ id: "2", status: "failed" }),
        ],
      }),
      historyWith({
        id: "import-older",
        status: "cancelled",
        exportParts: [storyStoredPart({ id: "3", status: "inspected", importId: "import-older" })],
      }),
    ]);

    expect(summary).toMatchObject({
      kind: "uploaded",
      storedFiles: 3,
      storedBytes: 144_000_000,
      storedImportIds: ["import-story", "import-older"],
      stillReading: false,
    });
    expect(summary.kind === "uploaded" && summary.parts.map(({ failed }) => failed)).toStrictEqual([
      false,
      true,
      false,
    ]);
  });

  it("keeps deleted parts listed without counting them as stored", () => {
    const summary = exportSummary([historyWith({ exportParts: [storyDeletedPart("1")] })]);

    expect(summary).toMatchObject({
      kind: "uploaded",
      storedFiles: 0,
      importIds: ["import-story"],
      storedImportIds: [],
    });
    expect(summary.kind === "uploaded" && summary.parts[0]?.deletedAt).toBeGreaterThan(
      STORY_STARTED_AT,
    );
  });

  it("notes parts an active import is still reading", () => {
    const summary = exportSummary([
      historyWith({ exportParts: [storyStoredPart({ id: "1", status: "inspecting" })] }),
    ]);

    expect(summary).toMatchObject({ kind: "uploaded", stillReading: true });
  });

  it("names the provider of the newest uploaded export", () => {
    const summary = exportSummary([
      storyHistoryRow(
        storyDiscordRow({
          source: "export",
          exportParts: [
            storyStoredPart({ id: "9", status: "imported", importId: "import-discord" }),
          ],
        }),
      ),
      historyWith({ id: "import-older", exportParts: [storyDeletedPart("1")] }),
    ]);

    expect(summary).toMatchObject({ kind: "uploaded", provider: "discord", storedFiles: 1 });
  });

  it("skips reservations that never finished uploading", () => {
    const summary = exportSummary([
      historyWith({
        exportParts: [{ ...storyStoredPart({ id: "1", status: "reserved" }), uploadedAt: null }],
      }),
    ]);

    expect(summary).toStrictEqual({ kind: "none" });
  });
});
