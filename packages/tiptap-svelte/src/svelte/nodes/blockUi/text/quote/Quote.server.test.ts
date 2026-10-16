import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, node, paragraph, text } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const quoteOf = (attrs?: Record<string, unknown>) => {
  const html = render(BlockUiStoryHarness, {
    props: {
      tree: block("Quote", node("uiQuote", attrs, [paragraph(text("The totals are off."))])),
      hydrationGate: true,
    },
  }).body.replace(/<!--[^>]*-->/gu, "");

  return html.slice(html.indexOf("<figure"), html.indexOf("</figure>"));
};

describe("Quote", () => {
  it("quotes the paragraphs through a six line label and links the attribution", () => {
    const quote = quoteOf({
      by: "Grace Hopper",
      at: "2026-10-02T15:04:00Z",
      href: "https://support.example.com/t/4812",
    });

    expect(quote).toContain('data-block-label="quote"');
    expect(quote).toContain("--block-ui-lines: 6");
    expect(quote).toContain("<p>The totals are off.</p>");
    expect(quote).toMatch(/<figcaption[^>]*><a href="https:\/\/support\.example\.com\/t\/4812"/u);
    expect(quote).toMatch(/data-block-label="meta"[^>]*>Grace Hopper<\/span>/u);
    expect(quote).toContain(">Oct 2, 2026, 3:04 PM UTC</time>");
    expect(quote).toContain("(opens in a new tab)");
  });

  it("shows the attribution as text without a link", () => {
    const quote = quoteOf({ by: "Grace Hopper" });

    expect(quote).toMatch(/>Grace Hopper<\/span>/u);
    expect(quote).not.toContain("<a ");
    expect(quote).not.toContain("<time");
  });

  it("names the source when only a link is given", () => {
    expect(quoteOf({ href: "https://support.example.com/t/4812" })).toContain(
      "<span>Source</span>",
    );
  });

  it("omits the caption without attribution", () => {
    expect(quoteOf()).not.toContain("<figcaption");
  });

  it("wraps a linked credit fully and clamps an unlinked one", () => {
    const linked = quoteOf({ by: "Grace Hopper", href: "https://support.example.com/t/4812" });
    const plain = quoteOf({ by: "Grace Hopper" });
    const caption = (quote: string) => quote.slice(quote.indexOf("<figcaption"));

    expect(caption(linked)).toMatch(/data-block-label="meta"[^>]*>Grace Hopper<\/span>/u);
    expect(caption(linked)).not.toContain("--block-ui-lines");
    expect(caption(linked)).not.toMatch(/<a [^>]*\stitle=/u);
    expect(caption(plain)).toContain("--block-ui-lines: 2");
  });
});
