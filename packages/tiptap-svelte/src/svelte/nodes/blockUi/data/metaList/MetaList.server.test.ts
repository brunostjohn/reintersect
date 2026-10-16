import type { JSONContent } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node, text } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body.replace(/<!--[\s\S]*?-->/gu, "");

describe("MetaList", () => {
  it("renders each item as a list entry with its inline content", () => {
    const body = html(
      node("uiMetaList", {}, [
        node("uiMetaItem", { icon: "git-branch" }, [text("main")]),
        node("uiMetaItem", { icon: "not-an-icon" }, [text("Updated today")]),
      ]),
    );

    expect(body).toMatch(/data-type="uiMetaList"[\s\S]*data-list-grid="meta"[\s\S]*<ul/u);
    expect(body.match(/<li[^>]*data-type="uiMetaItem"/gu)).toHaveLength(2);
    expect(body).toContain("main");
    expect(body).toContain("Updated today");
    expect(body.match(/<svg/gu)).toHaveLength(1);
  });

  it("draws the separator itself so authors never place one", () => {
    const body = html(
      node("uiMetaList", {}, [
        node("uiMetaItem", {}, [text("main")]),
        node("uiMetaItem", {}, [text("Updated today")]),
      ]),
    );

    expect(body).toContain("--list-separator: &quot; · &quot;");
    expect(body).toContain("after:content-[var(--list-separator)]");
    expect(body).toContain("last:after:content-none");
  });
});
