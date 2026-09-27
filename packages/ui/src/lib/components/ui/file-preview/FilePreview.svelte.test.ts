import type { ComponentProps } from "svelte";
import type { CodeFilePreviewBlock } from "./types.ts";
import { cleanup, render, screen } from "@testing-library/svelte";
import { Effect } from "effect";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import FilePreview from "./FilePreview.svelte";

const { peekSniffedText } = vi.hoisted(() => ({
  peekSniffedText: vi.fn<() => boolean | undefined>(),
}));

vi.mock("./viewport.ts", () => ({ inViewport: () => () => undefined }));

vi.mock("#lib/components/ui/file-preview/loaders/sniff.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./loaders/sniff.ts")>()),
  peekSniffedText,
  sniffFileIsText: () => Effect.succeed(true),
}));

const code = createRawSnippet((content: () => CodeFilePreviewBlock) => ({
  render: () => `<pre>${content().content}</pre>`,
}));

const renderPreview = (overrides: Partial<ComponentProps<typeof FilePreview>> = {}) =>
  render(FilePreview, {
    id: crypto.randomUUID(),
    fileName: "report.pdf",
    mimeType: "application/pdf",
    size: 2048,
    urls: { inline: `https://api.test/${crypto.randomUUID()}`, content: "direct" },
    source: "read_only",
    ...overrides,
  });

const expectGenericRow = (fileName: string) => {
  expect(screen.getByText(fileName)).toBeTruthy();
  expect(screen.getByText("2 KB")).toBeTruthy();
  expect(screen.queryByRole("button", { name: `Open ${fileName}` })).toBeNull();
};

afterEach(() => {
  cleanup();
  peekSniffedText.mockReset();
});

describe("FilePreview", () => {
  it("renders a PDF as a document card", () => {
    renderPreview();

    expect(screen.getByRole("button", { name: "Open report.pdf" })).toBeTruthy();
    expect(screen.getByText("PDF · 2 KB")).toBeTruthy();
  });

  it.each([
    { fileName: "notes.doc", mimeType: "application/msword" },
    { fileName: "deck.ppt", mimeType: "application/vnd.ms-powerpoint" },
    { fileName: "clip.mp4", mimeType: "video/mp4" },
    { fileName: "main.ts", mimeType: "application/typescript" },
  ])("falls back to the generic row for $fileName", ({ fileName, mimeType }) => {
    renderPreview({ fileName, mimeType });

    expectGenericRow(fileName);
  });

  it("falls back to the generic row while the file is unavailable", () => {
    renderPreview({ available: false });

    expectGenericRow("report.pdf");
  });

  it("previews text inline when a code snippet is provided", () => {
    renderPreview({ fileName: "main.ts", mimeType: "application/typescript", code });

    expect(screen.getByText("main.ts")).toBeTruthy();
    expect(screen.getByText("· 2 KB")).toBeTruthy();
  });

  it("previews an unknown file inline once the sniff finds text", () => {
    peekSniffedText.mockReturnValue(true);
    renderPreview({ fileName: "settings", mimeType: "", code });

    expect(screen.getByText("· 2 KB")).toBeTruthy();
  });

  it("previews a static unknown file inline when the sniff already found text", () => {
    peekSniffedText.mockReturnValue(true);
    renderPreview({ fileName: "settings", mimeType: "", code, live: false });

    expect(screen.getByText("· 2 KB")).toBeTruthy();
  });

  it("keeps a static unknown file on the generic row before any sniff", () => {
    peekSniffedText.mockReturnValue(undefined);
    renderPreview({ fileName: "settings", mimeType: "", code, live: false });

    expectGenericRow("settings");
  });

  it("keeps the generic row when the sniff finds binary content", () => {
    peekSniffedText.mockReturnValue(false);
    renderPreview({ fileName: "settings", mimeType: "", code });

    expectGenericRow("settings");
  });

  it("paints a static unknown file from its stored preview without a sniff", () => {
    peekSniffedText.mockReturnValue(undefined);
    renderPreview({
      fileName: "settings",
      mimeType: "",
      code,
      live: false,
      textPreview: { text: "retries = 3", complete: false },
    });

    expect(screen.getByText("retries = 3")).toBeTruthy();
  });
});
