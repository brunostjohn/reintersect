import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, header, node, paragraph, text } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const proseOf = (...content: ReadonlyArray<ReturnType<typeof node>>) => {
  const html = render(BlockUiStoryHarness, {
    props: {
      tree: block(
        "Notes",
        header({ title: [text("Release notes")] }),
        node("uiProse", undefined, content),
      ),
    },
  }).body.replace(/<!--[^>]*-->/gu, "");

  return html.slice(html.indexOf('data-type="uiProse"'));
};

describe("Prose", () => {
  it("renders paragraphs, lists and quotes inside a 12 line prose label", () => {
    const prose = proseOf(
      paragraph(text("Invoices are generated nightly.")),
      node("orderedList", { start: 3, type: null }, [
        node("listItem", undefined, [paragraph(text("Third step"))]),
      ]),
      node("blockquote", undefined, [paragraph(text("Keep exports running."))]),
    );

    expect(prose).toContain('data-block-label="prose"');
    expect(prose).toContain("--block-ui-lines: 12");
    expect(prose).toContain("<p>Invoices are generated nightly.</p>");
    expect(prose).toMatch(/<ol start="3"><li><p>Third step<\/p><\/li><\/ol>/u);
    expect(prose).toContain("<blockquote><p>Keep exports running.</p></blockquote>");
  });

  it("ranks prose headings below the block title and sizes them under the section title", () => {
    const prose = proseOf(
      node("heading", { level: 1 }, [text("Rollout")]),
      node("heading", { level: 2 }, [text("Regions")]),
      node("heading", { level: 3 }, [text("Canary")]),
    );

    expect(prose).toMatch(
      /<h5 class="m-0 text-sm font-semibold leading-5" data-prose-heading="1">Rollout<\/h5>/u,
    );
    expect(prose).toMatch(
      /<h6 class="m-0 text-sm font-medium leading-5" data-prose-heading="2">Regions<\/h6>/u,
    );
    expect(prose).toMatch(/<h6 [^>]*data-prose-heading="3">Canary<\/h6>/u);
  });

  it("wraps code blocks inside narrow containers", () => {
    expect(proseOf(paragraph(text("Run it.")))).toMatch(/class="block-ui-prose min-w-0 svelte-/u);
  });
});
