import { Either } from "effect";
import { describe, expect, it } from "vitest";
import {
  dedupeExportFiles,
  exportFileAccept,
  exportPartKey,
  SLACK_EXPORT_MAX_PART_BYTES,
  sameExportPart,
  validateExportFile,
} from "./validateExportFile";

const zip = (overrides: Partial<{ name: string; type: string; size: number }> = {}) => ({
  name: "Acme Slack export.zip",
  type: "application/zip",
  size: 48_000_000,
  ...overrides,
});

describe("validateExportFile", () => {
  it("accepts a .zip whatever MIME type the browser reports", () => {
    expect(Either.isRight(validateExportFile(zip(), "slack"))).toBe(true);
    expect(
      Either.isRight(validateExportFile(zip({ type: "application/x-zip-compressed" }), "slack")),
    ).toBe(true);
    expect(Either.isRight(validateExportFile(zip({ type: "", name: "EXPORT.ZIP" }), "slack"))).toBe(
      true,
    );
    expect(
      Either.isRight(validateExportFile(zip({ type: "application/octet-stream" }), "slack")),
    ).toBe(true);
  });

  it("rejects files without a .zip extension", () => {
    expect(validateExportFile(zip({ name: "export.tar.gz" }), "slack")).toStrictEqual(
      Either.left("not_zip"),
    );
    expect(
      validateExportFile(zip({ name: "export.pdf", type: "application/zip" }), "slack"),
    ).toStrictEqual(Either.left("not_zip"));
  });

  it("rejects empty files", () => {
    expect(validateExportFile(zip({ size: 0 }), "slack")).toStrictEqual(Either.left("empty"));
  });

  it("accepts a part at the size limit and rejects anything larger", () => {
    expect(
      Either.isRight(validateExportFile(zip({ size: SLACK_EXPORT_MAX_PART_BYTES }), "slack")),
    ).toBe(true);
    expect(
      validateExportFile(zip({ size: SLACK_EXPORT_MAX_PART_BYTES + 1 }), "slack"),
    ).toStrictEqual(Either.left("too_large"));
  });
});

describe("validateExportFile for Discord", () => {
  it("accepts DiscordChatExporter zips and JSON files", () => {
    expect(Either.isRight(validateExportFile(zip({ name: "Acme Discord.zip" }), "discord"))).toBe(
      true,
    );
    expect(
      Either.isRight(
        validateExportFile(
          zip({ name: "Acme - Text Channels - general [1234].JSON", type: "application/json" }),
          "discord",
        ),
      ),
    ).toBe(true);
  });

  it("rejects other formats DiscordChatExporter can write", () => {
    expect(validateExportFile(zip({ name: "general.html" }), "discord")).toStrictEqual(
      Either.left("not_zip"),
    );
    expect(validateExportFile(zip({ name: "general.csv" }), "discord")).toStrictEqual(
      Either.left("not_zip"),
    );
  });

  it("keeps JSON files out of Slack imports", () => {
    expect(validateExportFile(zip({ name: "channels.json" }), "slack")).toStrictEqual(
      Either.left("not_zip"),
    );
  });

  it("applies the same size limits", () => {
    expect(validateExportFile(zip({ name: "a.json", size: 0 }), "discord")).toStrictEqual(
      Either.left("empty"),
    );
    expect(
      validateExportFile(zip({ size: SLACK_EXPORT_MAX_PART_BYTES + 1 }), "discord"),
    ).toStrictEqual(Either.left("too_large"));
  });
});

describe("exportFileAccept", () => {
  it("lists the extensions each provider uploads", () => {
    expect(exportFileAccept("slack")).toBe(".zip");
    expect(exportFileAccept("discord")).toBe(".zip,.json");
  });
});

describe("dedupeExportFiles", () => {
  it("keeps the first of each name and size pair", () => {
    const first = zip();
    const renamed = zip({ name: "Other.zip" });
    const resized = zip({ size: 12 });

    expect(dedupeExportFiles([first, zip(), renamed, resized, renamed])).toStrictEqual([
      first,
      renamed,
      resized,
    ]);
  });
});

describe("export part identity", () => {
  it("matches parts by file name and size only", () => {
    expect(
      sameExportPart({ fileName: "a.zip", sizeBytes: 3 }, { fileName: "a.zip", sizeBytes: 3 }),
    ).toBe(true);
    expect(
      sameExportPart({ fileName: "a.zip", sizeBytes: 3 }, { fileName: "a.zip", sizeBytes: 4 }),
    ).toBe(false);
  });

  it("keys a part by import, size and name", () => {
    expect(exportPartKey("import-1", zip())).toBe("import-1:48000000:Acme Slack export.zip");
  });
});
