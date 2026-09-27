import type {
  CodeFilePreviewBlock,
  FilePreviewFile,
} from "#lib/components/ui/file-preview/types.js";
import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { Deferred, Effect } from "effect";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilePreviewFetchError } from "#lib/components/ui/file-preview/errors.js";
import CodeFilePreview from "./CodeFilePreview.svelte";

const { loadTextFile } = vi.hoisted(() => ({ loadTextFile: vi.fn() }));

vi.mock("#lib/components/ui/file-preview/loaders/text.js", () => ({ loadTextFile }));

const received = vi.fn<(content: CodeFilePreviewBlock) => void>();

const code = createRawSnippet((content: () => CodeFilePreviewBlock) => ({
  render: () => {
    received(content());
    return `<pre data-testid="code">${content().content}</pre>`;
  },
}));

const liveCode = createRawSnippet((content: () => CodeFilePreviewBlock) => ({
  render: () => `<pre data-testid="code"></pre>`,
  setup: (element) => {
    $effect(() => {
      element.textContent = content().content;
      received(content());
    });
  },
}));

const actions = createRawSnippet(() => ({
  render: () => "<button data-file-action></button>",
}));

const fileFor = (overrides: Partial<FilePreviewFile> = {}): FilePreviewFile => ({
  id: crypto.randomUUID(),
  fileName: "main.ts",
  mimeType: "application/typescript",
  size: 40,
  urls: { inline: `https://api.test/${crypto.randomUUID()}`, content: "direct" },
  ...overrides,
});

afterEach(() => {
  cleanup();
  loadTextFile.mockReset();
  received.mockReset();
});

describe("CodeFilePreview", () => {
  it("hands the loaded text, language and file label to the code snippet", async () => {
    loadTextFile.mockReturnValue(
      Effect.succeed({ text: "const answer = 42;", truncated: false, lineCount: 1 }),
    );

    const { getByTestId } = render(CodeFilePreview, {
      file: fileFor(),
      live: true,
      source: "read_only",
      code,
    });

    await waitFor(() => expect(getByTestId("code").textContent).toBe("const answer = 42;"));
    expect(received).toHaveBeenCalledWith({
      language: "typescript",
      content: "const answer = 42;",
      truncated: false,
      fileName: "main.ts",
      sizeLabel: "40 B",
    });
    expect(screen.queryByText("main.ts")).toBeNull();
  });

  it("passes the file actions to the code snippet instead of rendering them", async () => {
    loadTextFile.mockReturnValue(
      Effect.succeed({ text: "const answer = 42;", truncated: false, lineCount: 1 }),
    );

    const { container, getByTestId } = render(CodeFilePreview, {
      file: fileFor(),
      live: true,
      source: "read_only",
      code,
      actions,
    });

    await waitFor(() => expect(getByTestId("code")).toBeTruthy());
    expect(received.mock.lastCall?.[0].actions).toBe(actions);
    expect(container.querySelector("[data-file-action]")).toBeNull();
  });

  it("keeps the file name, size and actions on a failed preview", async () => {
    loadTextFile.mockReturnValue(Effect.fail(new FilePreviewFetchError({ stage: "object" })));

    const { container } = render(CodeFilePreview, {
      file: fileFor(),
      live: true,
      source: "read_only",
      code,
      actions,
    });

    await waitFor(() => expect(screen.getByText("Preview unavailable")).toBeTruthy());
    expect(screen.getByText("main.ts")).toBeTruthy();
    expect(screen.getByText("· 40 B")).toBeTruthy();
    expect(container.querySelector("[data-file-action]")).not.toBeNull();
    expect(received).not.toHaveBeenCalled();
  });

  it("reserves the collapsed code block height before the text is ready", () => {
    loadTextFile.mockReturnValue(Effect.never);

    const { container } = render(CodeFilePreview, {
      file: fileFor({ size: 4096 }),
      live: true,
      source: "read_only",
      code,
    });

    expect(container.querySelector(".min-h-\\[30rem\\]")).not.toBeNull();
    expect(screen.getByText("main.ts")).toBeTruthy();
    expect(screen.getByText("· 4 KB")).toBeTruthy();
    expect(received).not.toHaveBeenCalled();
  });

  it("paints a partial stored preview before the bytes arrive, then swaps in the full text", async () => {
    const gate = Effect.runSync(Deferred.make<void>());
    loadTextFile.mockReturnValue(
      Deferred.await(gate).pipe(
        Effect.as({ text: "const a = 1;\nconst b = 2;", truncated: false, lineCount: 2 }),
      ),
    );

    const { getByTestId } = render(CodeFilePreview, {
      file: fileFor({ size: 26, textPreview: { text: "const a = 1;", complete: false } }),
      live: true,
      source: "read_only",
      code: liveCode,
    });

    await waitFor(() => expect(loadTextFile).toHaveBeenCalledOnce());
    expect(getByTestId("code").textContent).toBe("const a = 1;");
    expect(received.mock.lastCall?.[0]).toMatchObject({
      content: "const a = 1;",
      language: "typescript",
      truncated: false,
    });

    Effect.runSync(Deferred.succeed(gate, undefined));

    await waitFor(() => expect(getByTestId("code").textContent).toBe("const a = 1;\nconst b = 2;"));
    expect(received.mock.lastCall?.[0].content).toBe("const a = 1;\nconst b = 2;");
  });

  it("renders a complete stored preview without fetching the file", () => {
    const { getByTestId } = render(CodeFilePreview, {
      file: fileFor({ size: 18, textPreview: { text: "const answer = 42;", complete: true } }),
      live: true,
      source: "read_only",
      code,
    });

    expect(getByTestId("code").textContent).toBe("const answer = 42;");
    expect(loadTextFile).not.toHaveBeenCalled();
  });

  it("paints the stored preview on a static surface that never loads", () => {
    const { getByTestId } = render(CodeFilePreview, {
      file: fileFor({ size: 4096, textPreview: { text: "line one\nline two", complete: false } }),
      live: false,
      source: "read_only",
      code,
    });

    expect(getByTestId("code").textContent).toBe("line one\nline two");
    expect(screen.queryByText(/Showing the first/)).toBeNull();
    expect(loadTextFile).not.toHaveBeenCalled();
  });

  it("keeps the stored preview on screen when the full load fails", async () => {
    loadTextFile.mockReturnValue(Effect.fail(new FilePreviewFetchError({ stage: "object" })));

    const { getByTestId } = render(CodeFilePreview, {
      file: fileFor({ size: 4096, textPreview: { text: "line one", complete: false } }),
      live: true,
      source: "read_only",
      code,
    });

    await waitFor(() => expect(loadTextFile).toHaveBeenCalledOnce());
    expect(getByTestId("code").textContent).toBe("line one");
    expect(screen.queryByText("Preview unavailable")).toBeNull();
  });
});
