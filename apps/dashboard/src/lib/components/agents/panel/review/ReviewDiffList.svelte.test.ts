import type { SelectedLineRange } from "@pierre/diffs";
import { cleanup, render } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReviewDiffList from "./ReviewDiffList.svelte";

interface ViewOptions {
  readonly onGutterUtilityClick: (
    range: SelectedLineRange,
    context: { readonly item: { readonly id: string } },
  ) => void;
}

const { created, clearSelectedLines } = vi.hoisted(() => ({
  created: vi.fn<(options: ViewOptions) => void>(),
  clearSelectedLines: vi.fn(),
}));

vi.mock("@pierre/diffs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@pierre/diffs")>()),
  CodeView: class MockCodeView {
    constructor(options: ViewOptions) {
      created(options);
    }

    setup = vi.fn();
    setSlotCoordinator = vi.fn();
    setOptions = vi.fn();
    setItems = vi.fn();
    render = vi.fn();
    cleanUp = vi.fn();
    clearSelectedLines = clearSelectedLines;
  },
}));

afterEach(cleanup);

describe("ReviewDiffList", () => {
  it("clears each gutter selection after the viewer commits it so another line can be commented on", async () => {
    const onDraft = vi.fn();
    const committed = vi.fn();

    render(ReviewDiffList, {
      files: [],
      patchOf: () => undefined,
      annotationsOf: () => [],
      collapsed: new Set<string>(),
      canComment: true,
      onToggle: vi.fn(),
      onDraft,
      onRendered: vi.fn(),
      annotation: createRawSnippet(() => ({ render: () => "<span></span>" })),
    });

    const options = created.mock.calls[0]?.[0];

    expect(options).toBeDefined();

    for (const line of [3, 4, 3]) {
      options?.onGutterUtilityClick(
        { start: line, end: line, side: "additions" },
        { item: { id: "src/index.ts" } },
      );
      committed();
      await Promise.resolve();
    }

    expect(onDraft.mock.calls).toStrictEqual([
      ["src/index.ts", { side: "additions", startLine: 3, endLine: 3 }],
      ["src/index.ts", { side: "additions", startLine: 4, endLine: 4 }],
      ["src/index.ts", { side: "additions", startLine: 3, endLine: 3 }],
    ]);
    expect(clearSelectedLines).toHaveBeenCalledTimes(3);

    for (const [index, clearOrder] of clearSelectedLines.mock.invocationCallOrder.entries()) {
      expect(clearOrder).toBeGreaterThan(committed.mock.invocationCallOrder[index] ?? Infinity);
    }
  });
});
