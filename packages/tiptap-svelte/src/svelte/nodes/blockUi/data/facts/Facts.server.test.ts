import type { JSONContent } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node, text } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body.replace(/<!--[\s\S]*?-->/gu, "");

describe("Facts", () => {
  it("renders label and value pairs as one description list grid", () => {
    const body = html(
      node("uiFacts", {}, [
        node("uiFact", { label: "Customer" }, [text("Acme Corporation")]),
        node("uiFact", { label: "Renewal" }, [text("12 November 2026")]),
      ]),
    );

    expect(body).toMatch(/data-list-grid="facts"[\s\S]*<dl/u);
    expect(body).toMatch(/<dt[^>]*>[\s\S]*Customer[\s\S]*<\/dt>/u);
    expect(body).toMatch(/<dd[^>]*>[\s\S]*Acme Corporation[\s\S]*<\/dd>/u);
    expect(body.match(/<dt/gu)).toHaveLength(2);
  });

  it("caps the label column and stacks it above the value below the list breakpoint", () => {
    const body = html(node("uiFacts", {}, [node("uiFact", { label: "Owner" }, [text("Ada")])]));

    expect(body).toContain("--list-label-min: 96px");
    expect(body).toContain("--list-label-max: 35%");
    expect(body).toContain("grid-cols-[minmax(0,1fr)]");
    expect(body).toContain(
      "@[320px]/list:grid-cols-[fit-content(var(--list-label-max))_minmax(0,1fr)]",
    );
  });

  it("skips a fact whose label is missing", () => {
    const body = html(
      node("uiFacts", {}, [
        node("uiFact", { label: "" }, [text("Orphan")]),
        node("uiFact", { label: "Kept" }, [text("Value")]),
      ]),
    );

    expect(body.match(/<dt/gu)).toHaveLength(1);
    expect(body).not.toContain("Orphan");
  });
});
