import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import SpreadsheetCard from "./SpreadsheetCard.svelte";

const { observed, loadDelimitedPreview, loadSpreadsheetFile } = vi.hoisted(() => ({
  observed: vi.fn<(element: HTMLElement) => void>(),
  loadDelimitedPreview: vi.fn(),
  loadSpreadsheetFile: vi.fn(),
}));

vi.mock("#lib/components/ui/file-preview/viewport.ts", () => ({
  inViewport: () => (element: HTMLElement) => observed(element),
}));

vi.mock("#lib/components/ui/file-preview/loaders/spreadsheet.js", () => ({
  loadDelimitedPreview,
  loadSpreadsheetFile,
  peekWorkbook: () => undefined,
}));

const csvFile = (textPreview: FilePreviewFile["textPreview"]): FilePreviewFile => ({
  id: crypto.randomUUID(),
  fileName: "people.csv",
  mimeType: "text/csv",
  size: 64,
  urls: { inline: `https://api.test/${crypto.randomUUID()}`, content: "direct" },
  textPreview,
});

const previewWorkbook = {
  sheets: [
    {
      name: "Sheet1",
      rows: [
        ["name", "note"],
        ["Ada", "line one\nline two"],
      ],
      truncated: false,
    },
  ],
};

afterEach(() => {
  cleanup();
  observed.mockReset();
  loadDelimitedPreview.mockReset();
  loadSpreadsheetFile.mockReset();
});

describe("SpreadsheetCard", () => {
  it("observes the open button so the preview auto-loads in view", () => {
    render(SpreadsheetCard, {
      file: {
        id: crypto.randomUUID(),
        fileName: "budget.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        size: 2048,
        urls: { inline: `https://api.test/${crypto.randomUUID()}`, content: "direct" },
      },
      source: "read_only",
      live: true,
    });

    expect(observed).toHaveBeenCalledWith(screen.getByRole("button", { name: "Open budget.xlsx" }));
  });

  it("paints a CSV snapshot from the stored preview without fetching the file", async () => {
    loadDelimitedPreview.mockReturnValue(Effect.succeed(previewWorkbook));
    const text = 'name,note\nAda,"line one\nline two"';

    render(SpreadsheetCard, {
      file: csvFile({ text, complete: true }),
      source: "read_only",
      live: true,
    });

    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    expect(loadDelimitedPreview).toHaveBeenCalledWith({ key: expect.any(String), text });
    expect(loadSpreadsheetFile).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Open people.csv" }).hasAttribute("disabled")).toBe(
      false,
    );
  });

  it("paints a partial CSV preview on a static surface that never loads", async () => {
    loadDelimitedPreview.mockReturnValue(Effect.succeed(previewWorkbook));

    render(SpreadsheetCard, {
      file: csvFile({ text: "name,note\nAda,x", complete: false }),
      source: "read_only",
      live: false,
    });

    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    expect(loadSpreadsheetFile).not.toHaveBeenCalled();
  });

  it("ignores a text preview on a workbook that is not delimited text", () => {
    render(SpreadsheetCard, {
      file: {
        ...csvFile({ text: "PK", complete: true }),
        fileName: "budget.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
      source: "read_only",
      live: true,
    });

    expect(loadDelimitedPreview).not.toHaveBeenCalled();
  });
});
