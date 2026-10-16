import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, footer, line } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (tree: unknown) =>
  render(BlockUiStoryHarness, { props: { tree } }).body.replace(/<!--[^>]*-->/gu, "");

const footerOf = (html: string) => html.slice(html.indexOf("<footer"), html.indexOf("</footer>"));

describe("Footer", () => {
  it("renders the author footer inside the block footer before the attribution", () => {
    const html = htmlOf(block("Poll", line("Lisbon leads."), footer(line("Closes Friday"))));
    const region = footerOf(html);

    expect(region).toContain('data-type="uiFooter"');
    expect(region.indexOf("Closes Friday")).toBeLessThan(region.indexOf("via Acme Deploys"));
    expect(html.indexOf("Lisbon leads.")).toBeLessThan(html.indexOf("<footer"));
  });

  it("sets footer text in the quiet meta role with a two line clamp", () => {
    const region = footerOf(htmlOf(block("Poll", line("Body"), footer(line("Closes Friday")))));

    expect(region).toMatch(
      /data-type="uiText"[^>]*class="[^"]*text-\[13px\][^"]*text-tone-neutral/u,
    );
    expect(region).toMatch(/<div [^>]*data-block-label="meta"[^>]*>Closes Friday<\/div>/u);
    expect(region).toMatch(/<div [^>]*--block-ui-lines: 2[^>]*>Closes Friday<\/div>/u);
  });
});
