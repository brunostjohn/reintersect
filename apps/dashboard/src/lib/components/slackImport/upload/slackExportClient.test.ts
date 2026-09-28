import { describe, expect, it } from "vitest";
import { storyExportPart } from "$lib/components/slackImport/story/slackStoryFixtures";
import { exportReadyToStart } from "./slackExportClient";

const IMPORT_ID = storyExportPart("part-1", "uploaded").importId;

describe("exportReadyToStart", () => {
  it("is ready once one part is uploaded and nothing is uploading", () => {
    expect(
      exportReadyToStart({
        importId: IMPORT_ID,
        exportParts: [storyExportPart("part-1", "inspecting")],
        uploading: false,
      }),
    ).toBe(true);
  });

  it("ignores stale reservations with no local upload behind them", () => {
    expect(
      exportReadyToStart({
        importId: IMPORT_ID,
        exportParts: [
          storyExportPart("part-1", "inspected"),
          storyExportPart("part-2", "reserved"),
        ],
        uploading: false,
      }),
    ).toBe(true);
  });

  it("waits while a local upload is queued or running", () => {
    expect(
      exportReadyToStart({
        importId: IMPORT_ID,
        exportParts: [storyExportPart("part-1", "uploaded")],
        uploading: true,
      }),
    ).toBe(false);
  });

  it("blocks when a server part failed", () => {
    expect(
      exportReadyToStart({
        importId: IMPORT_ID,
        exportParts: [storyExportPart("part-1", "uploaded"), storyExportPart("part-2", "failed")],
        uploading: false,
      }),
    ).toBe(false);
  });

  it("needs at least one uploaded part for this import", () => {
    expect(
      exportReadyToStart({
        importId: IMPORT_ID,
        exportParts: [storyExportPart("part-1", "reserved")],
        uploading: false,
      }),
    ).toBe(false);
    expect(
      exportReadyToStart({
        importId: "another-import",
        exportParts: [storyExportPart("part-1", "uploaded")],
        uploading: false,
      }),
    ).toBe(false);
  });
});
