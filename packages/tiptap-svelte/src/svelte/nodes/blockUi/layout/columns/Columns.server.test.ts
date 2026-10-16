import { columnsMinWidth } from "@reintersect/tiptap/isomorphic/blockUiView";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, columns, line } from "#svelte/nodes/blockUi/frame/storyTree.ts";
import { BLOCK_UI_COLUMNS_CLASS } from "#svelte/nodes/blockUi/layout/visual.ts";

const columnsOf = (count: number) => {
  const html = render(BlockUiStoryHarness, {
    props: {
      tree: block(
        "Columns",
        columns(...Array.from({ length: count }, (_, index) => [line(`Column ${index + 1}`)])),
      ),
    },
  }).body.replace(/<!--[^>]*-->/gu, "");

  return {
    container: html.match(/data-type="uiColumns" data-columns="(\d)" class="([^"]*)"/u),
    grid: html.match(/data-type="uiColumns"[^>]*><div class="([^"]*)"/u)?.[1]?.split(" ") ?? [],
    columns: html.match(/data-type="uiColumn"/gu)?.length ?? 0,
  };
};

describe("Columns", () => {
  it("measures its own box instead of the frame's", () => {
    expect(columnsOf(2).container?.[2]).toContain("@container/columns");
  });

  it.each([2, 3] as const)("goes from one track straight to %i at columnsMinWidth", (count) => {
    const { grid, columns: rendered } = columnsOf(count);

    expect(BLOCK_UI_COLUMNS_CLASS[count]).toBe(
      `@[${columnsMinWidth(count)}px]/columns:grid-cols-${count}`,
    );
    expect(grid).toEqual(
      expect.arrayContaining(["grid-cols-1", "gap-6", BLOCK_UI_COLUMNS_CLASS[count]]),
    );
    expect(rendered).toBe(count);
  });

  it("never offers an intermediate 2+1 layout for three columns", () => {
    expect(columnsOf(3).grid.some((name) => name.endsWith("grid-cols-2"))).toBe(false);
  });

  it("keeps rendering when the column count is outside the catalog limits", () => {
    expect(columnsOf(1).columns).toBe(1);
    expect(columnsOf(1).grid.some((name) => name.startsWith("@["))).toBe(false);
    expect(columnsOf(4).grid).toContain(BLOCK_UI_COLUMNS_CLASS[3]);
  });
});
