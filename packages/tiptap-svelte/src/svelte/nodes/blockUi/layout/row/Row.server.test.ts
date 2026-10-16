import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, line, node } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (...content: ReadonlyArray<ReturnType<typeof node>>) =>
  render(BlockUiStoryHarness, { props: { tree: block("Row", ...content) } }).body.replace(
    /<!--[^>]*-->/gu,
    "",
  );

const button = (label: string) =>
  node("uiButton", { buttonType: "link", label, href: "https://example.com/" });

describe("Row", () => {
  it("unwraps a row with a single child", () => {
    const html = htmlOf(node("uiRow", undefined, [line("Alone")]));

    expect(html).not.toContain('data-type="uiRow"');
    expect(html).toContain("Alone");
  });

  it("puts text first and accessory buttons in a trailing group that wraps as one", () => {
    const html = htmlOf(
      node("uiRow", undefined, [line("Ship notes"), button("Edit"), button("Share")]),
    );
    const leading = html.slice(html.indexOf("data-row-leading"), html.indexOf("data-row-trailing"));
    const trailing = html.slice(html.indexOf("data-row-trailing"));

    expect(html).toMatch(/data-type="uiRow" class="flex min-w-0 flex-wrap items-center gap-2"/u);
    expect(leading).toContain("Ship notes");
    expect(leading).not.toContain("Edit");
    expect(trailing).toContain("Edit");
    expect(trailing).toContain("Share");
  });

  it("omits the trailing group when the row has no accessories", () => {
    const html = htmlOf(node("uiRow", undefined, [line("Left"), line("Right")]));

    expect(html).toContain("data-row-leading");
    expect(html).not.toContain("data-row-trailing");
  });
});
